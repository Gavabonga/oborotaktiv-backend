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

module.exports = router;
