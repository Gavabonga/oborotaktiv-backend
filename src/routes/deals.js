const express = require('express');
const { query } = require('../db');
const { authRequired } = require('../auth');
const { isEmailVerificationRequired } = require('../mailer');
const { dealToApi, messageToApi, userToApi, listingToApi } = require('../serializers');
const { asyncHandler, uid, dateOffset, now, insert, canAccessDeal } = require('../utils');

const router = express.Router();

async function getDealWithMessages(id) {
  const result = await query('SELECT * FROM deals WHERE id = $1', [id]);
  if (!result.rows[0]) return null;
  const messages = await query('SELECT * FROM deal_messages WHERE deal_id = $1 ORDER BY created_at ASC', [id]);
  const deal = result.rows[0];
  const [seller, buyer, listing] = await Promise.all([
    query('SELECT * FROM users WHERE id = $1', [deal.seller_id]),
    query('SELECT * FROM users WHERE id = $1', [deal.buyer_id]),
    query('SELECT * FROM listings WHERE id = $1', [deal.listing_id]),
  ]);
  return {
    ...dealToApi(deal, messages.rows),
    seller: userToApi(seller.rows[0]),
    buyer: userToApi(buyer.rows[0]),
    listing: listingToApi(listing.rows[0]),
  };
}

router.post('/', authRequired, asyncHandler(async (req, res) => {
  const { listingId, comment } = req.body;
  if (['admin', 'partner'].includes(req.user.role)) return res.status(403).json({ error: 'Эта роль не может создавать сделку' });
  if (isEmailVerificationRequired() && Number(req.user.email_verified) !== 1) return res.status(403).json({ error: 'Сначала подтвердите email', requiresEmailVerification: true });
  const listingResult = await query('SELECT * FROM listings WHERE id = $1', [listingId]);
  const listing = listingResult.rows[0];
  if (!listing || listing.status !== 'active') return res.status(404).json({ error: 'Активное объявление не найдено' });
  if (listing.owner_id === req.user.id) return res.status(400).json({ error: 'Нельзя откликнуться на собственное объявление' });
  const existing = await query('SELECT id FROM deals WHERE listing_id = $1 AND (buyer_id = $2 OR seller_id = $2)', [listingId, req.user.id]);
  if (existing.rows[0]) return res.json({ item: await getDealWithMessages(existing.rows[0].id) });
  const isPurchase = listing.type === 'purchase';
  const sellerId = isPurchase ? req.user.id : listing.owner_id;
  const buyerId = isPurchase ? listing.owner_id : req.user.id;
  const dealType = isPurchase ? 'sale' : listing.type;
  const nextPayment = dateOffset(3);
  const deal = {
    id: uid('d'), listing_id: listingId, seller_id: sellerId, buyer_id: buyerId, type: dealType, status: 'new', created_at: dateOffset(0),
    rental_start: listing.type === 'rent' ? dateOffset(1) : null, rental_end: listing.type === 'rent' ? dateOffset(365) : null,
    rental_amount: listing.type === 'rent' ? listing.price : null, payment_day: listing.type === 'rent' ? Number(nextPayment.slice(-2)) : null,
    payment_status: listing.type === 'rent' ? 'pending' : null, next_payment: listing.type === 'rent' ? nextPayment : null,
  };
  await insert('deals', deal);
  const cleanComment = String(comment || '').trim().slice(0, 1000);
  const systemText = isPurchase ? 'Продавец откликнулся на заявку на покупку.' : 'Сделка создана после отклика на объявление.';
  await insert('deal_messages', { id: uid('m'), deal_id: deal.id, from_user_id: null, text: cleanComment ? `${systemText} Комментарий покупателя: ${cleanComment}` : systemText, created_at: now() });
  res.status(201).json({ item: await getDealWithMessages(deal.id) });
}));

router.get('/mine', authRequired, asyncHandler(async (req, res) => {
  const result = req.user.role === 'admin'
    ? await query('SELECT * FROM deals ORDER BY created_at DESC')
    : await query('SELECT * FROM deals WHERE seller_id = $1 OR buyer_id = $1 ORDER BY created_at DESC', [req.user.id]);
  const items = [];
  for (const deal of result.rows) items.push(await getDealWithMessages(deal.id));
  res.json({ items, count: items.length });
}));

router.get('/:id', authRequired, asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM deals WHERE id = $1', [req.params.id]);
  const deal = result.rows[0];
  if (!deal) return res.status(404).json({ error: 'Сделка не найдена' });
  if (!canAccessDeal(req.user, deal)) return res.status(403).json({ error: 'Нет доступа к сделке' });
  res.json({ item: await getDealWithMessages(deal.id) });
}));

router.patch('/:id/status', authRequired, asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM deals WHERE id = $1', [req.params.id]);
  const deal = result.rows[0];
  if (!deal) return res.status(404).json({ error: 'Сделка не найдена' });
  if (!canAccessDeal(req.user, deal)) return res.status(403).json({ error: 'Нет доступа к сделке' });
  const order = deal.type === 'rent' ? ['new', 'agreed', 'contract', 'paid', 'transfer', 'active', 'completed'] : ['new', 'agreed', 'contract', 'paid', 'transfer', 'completed'];
  const index = order.indexOf(deal.status);
  const nextStatus = order[index + 1];
  if (!nextStatus || req.body.status !== nextStatus) return res.status(400).json({ error: `Следующий этап: ${nextStatus || 'завершена'}` });
  await query('UPDATE deals SET status = $1 WHERE id = $2', [nextStatus, deal.id]);
  await insert('deal_messages', { id: uid('m'), deal_id: deal.id, from_user_id: null, text: `Статус сделки изменён: ${nextStatus}.`, created_at: now() });
  res.json({ item: await getDealWithMessages(deal.id) });
}));

router.post('/:id/messages', authRequired, asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM deals WHERE id = $1', [req.params.id]);
  const deal = result.rows[0];
  if (!deal) return res.status(404).json({ error: 'Сделка не найдена' });
  if (!canAccessDeal(req.user, deal)) return res.status(403).json({ error: 'Нет доступа к чату' });
  const text = String(req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Сообщение не может быть пустым' });
  const message = { id: uid('m'), deal_id: deal.id, from_user_id: req.user.id, text, created_at: now() };
  await insert('deal_messages', message);
  res.status(201).json({ item: messageToApi(message) });
}));

module.exports = router;
