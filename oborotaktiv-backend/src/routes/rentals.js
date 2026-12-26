const express = require('express');
const { query } = require('../db');
const { authRequired } = require('../auth');
const { dealToApi, listingToApi } = require('../serializers');
const { asyncHandler, dateOffset, now, insert, canAccessDeal } = require('../utils');

const router = express.Router();

router.get('/mine', authRequired, asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM deals WHERE rental_start IS NOT NULL AND (seller_id = $1 OR buyer_id = $1) ORDER BY next_payment ASC', [req.user.id]);
  const items = [];
  for (const deal of result.rows) {
    const listing = await query('SELECT * FROM listings WHERE id = $1', [deal.listing_id]);
    items.push({ ...dealToApi(deal), listing: listingToApi(listing.rows[0]) });
  }
  res.json({ items, count: items.length });
}));

router.post('/:dealId/pay', authRequired, asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM deals WHERE id = $1', [req.params.dealId]);
  const deal = result.rows[0];
  if (!deal) return res.status(404).json({ error: 'Сделка не найдена' });
  if (!canAccessDeal(req.user, deal)) return res.status(403).json({ error: 'Нет доступа к аренде' });
  if (!deal.rental_start) return res.status(400).json({ error: 'Это не арендная сделка' });
  const nextPayment = dateOffset(30);
  await query('UPDATE deals SET payment_status = $1, next_payment = $2, payment_day = $3 WHERE id = $4', ['paid', nextPayment, Number(nextPayment.slice(-2)), deal.id]);
  await insert('deal_messages', { id: `m_${Date.now()}`, deal_id: deal.id, from_user_id: null, text: 'Платёж аренды отмечен оплаченным (демо).', created_at: now() });
  const updated = await query('SELECT * FROM deals WHERE id = $1', [deal.id]);
  res.json({ item: dealToApi(updated.rows[0]) });
}));

module.exports = router;
