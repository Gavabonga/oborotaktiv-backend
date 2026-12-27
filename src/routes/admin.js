const express = require('express');
const { query } = require('../db');
const { authRequired, requireRole } = require('../auth');
const { userToApi, listingToApi, tariffToApi } = require('../serializers');
const { asyncHandler } = require('../utils');

const router = express.Router();
router.use(authRequired, requireRole('admin'));

router.get('/overview', asyncHandler(async (req, res) => {
  const [users, listings, deals, requests] = await Promise.all([
    query('SELECT COUNT(*) AS count FROM users'), query('SELECT COUNT(*) AS count FROM listings'),
    query('SELECT COUNT(*) AS count FROM deals'), query('SELECT COUNT(*) AS count FROM partner_requests'),
  ]);
  const [allUsers, pendingUsers, pendingListings] = await Promise.all([
    query('SELECT * FROM users ORDER BY created_at ASC'),
    query("SELECT * FROM users WHERE role = 'company' AND verified = 0"),
    query("SELECT * FROM listings WHERE status = 'pending'"),
  ]);
  res.json({
    counts: { users: Number(users.rows[0].count), listings: Number(listings.rows[0].count), deals: Number(deals.rows[0].count), partnerRequests: Number(requests.rows[0].count) },
    users: allUsers.rows.map(userToApi),
    pendingUsers: pendingUsers.rows.map(userToApi),
    pendingListings: pendingListings.rows.map(listingToApi),
  });
}));

router.patch('/users/:id/verify', asyncHandler(async (req, res) => {
  const result = await query('UPDATE users SET verified = 1 WHERE id = $1 RETURNING *', [req.params.id]);
  if (!result.rows[0]) return res.status(404).json({ error: 'Пользователь не найден' });
  res.json({ item: userToApi(result.rows[0]) });
}));

router.patch('/listings/:id/moderate', asyncHandler(async (req, res) => {
  if (!['active', 'rejected'].includes(req.body.status)) return res.status(400).json({ error: 'Некорректный статус модерации' });
  const result = await query('UPDATE listings SET status = $1 WHERE id = $2 RETURNING *', [req.body.status, req.params.id]);
  if (!result.rows[0]) return res.status(404).json({ error: 'Объявление не найдено' });
  res.json({ item: listingToApi(result.rows[0]) });
}));

router.get('/tariffs', asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM tariffs ORDER BY package_key');
  res.json({ items: result.rows.map(tariffToApi) });
}));

router.patch('/tariffs', asyncHandler(async (req, res) => {
  for (const key of ['basic', 'premium']) {
    const value = req.body[key];
    if (!value) continue;
    await query('UPDATE tariffs SET price_monthly = $1, price_yearly = $2, listings_limit = $3 WHERE package_key = $4', [value.priceMonthly ?? null, value.priceYearly ?? null, Number(value.listingsLimit), key]);
  }
  const result = await query('SELECT * FROM tariffs ORDER BY package_key');
  res.json({ items: result.rows.map(tariffToApi) });
}));

// Связи пользователя, которые мешают удалению.
async function userActivity(userId) {
  const checks = {
    listings: 'SELECT COUNT(*) AS count FROM listings WHERE owner_id = $1',
    deals: 'SELECT COUNT(*) AS count FROM deals WHERE seller_id = $1 OR buyer_id = $1',
    partnerRequests: 'SELECT COUNT(*) AS count FROM partner_requests WHERE partner_id = $1',
    payments: 'SELECT COUNT(*) AS count FROM payments WHERE user_id = $1',
    messages: 'SELECT COUNT(*) AS count FROM deal_messages WHERE from_user_id = $1',
  };
  const activity = {};
  for (const [key, text] of Object.entries(checks)) {
    const result = await query(text, [userId]);
    activity[key] = Number(result.rows[0].count);
  }
  return activity;
}

function hasHistory(activity) {
  // Пользователи с объявлениями, сделками и заявками не удаляются: иначе сломается история сделок.
  return activity.listings > 0 || activity.deals > 0 || activity.partnerRequests > 0 || activity.messages > 0;
}

async function deleteUserRows(userId) {
  await query('DELETE FROM email_verifications WHERE user_id = $1', [userId]);
  await query('UPDATE support_tickets SET user_id = NULL WHERE user_id = $1', [userId]);
  await query('DELETE FROM payments WHERE user_id = $1', [userId]);
  await query('DELETE FROM users WHERE id = $1', [userId]);
}

router.delete('/users/:id', asyncHandler(async (req, res) => {
  const found = await query('SELECT * FROM users WHERE id = $1', [req.params.id]);
  const target = found.rows[0];
  if (!target) return res.status(404).json({ error: 'Пользователь не найден' });
  if (target.id === req.user.id) return res.status(400).json({ error: 'Нельзя удалить самого себя' });
  if (target.role === 'admin') return res.status(400).json({ error: 'Администраторов удалять нельзя' });
  const activity = await userActivity(target.id);
  if (hasHistory(activity)) {
    return res.status(409).json({ error: 'У пользователя есть объявления, сделки или заявки. Удаление запрещено, чтобы не сломать историю.', activity });
  }
  await deleteUserRows(target.id);
  res.json({ deleted: true, id: target.id, email: target.email });
}));

// Очистка «мусорных» аккаунтов: email не подтверждён и нет никакой активности.
// По умолчанию только показывает список (dryRun), удаляет при dryRun: false.
router.post('/users/cleanup', asyncHandler(async (req, res) => {
  const dryRun = req.body.dryRun !== false;
  const unverified = await query("SELECT * FROM users WHERE email_verified = 0 AND role != 'admin'");
  const candidates = [];
  for (const user of unverified.rows) {
    const activity = await userActivity(user.id);
    if (!hasHistory(activity) && activity.payments === 0) {
      candidates.push({ id: user.id, email: user.email, name: user.name, createdAt: user.created_at });
    }
  }
  if (!dryRun) {
    for (const item of candidates) await deleteUserRows(item.id);
  }
  res.json({ dryRun, count: candidates.length, items: candidates });
}));

module.exports = router;
