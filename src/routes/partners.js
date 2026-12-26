const express = require('express');
const { query } = require('../db');
const { authRequired, requireRole } = require('../auth');
const { partnerRequestToApi, dealToApi, listingToApi, userToApi } = require('../serializers');
const { asyncHandler, uid, dateOffset, insert, canAccessDeal } = require('../utils');

const router = express.Router();
const services = ['delivery', 'audit', 'instruction', 'selection'];

router.post('/deals/:dealId/partner-requests', authRequired, asyncHandler(async (req, res) => {
  const dealResult = await query('SELECT * FROM deals WHERE id = $1', [req.params.dealId]);
  const deal = dealResult.rows[0];
  if (!deal) return res.status(404).json({ error: 'Сделка не найдена' });
  if (!canAccessDeal(req.user, deal)) return res.status(403).json({ error: 'Нет доступа к сделке' });
  const service = req.body.service || 'delivery';
  if (!services.includes(service)) return res.status(400).json({ error: 'Некорректная услуга' });
  const partner = await query("SELECT id FROM users WHERE role = 'partner' ORDER BY created_at ASC LIMIT 1");
  if (!partner.rows[0]) return res.status(400).json({ error: 'Партнёр не найден' });
  const request = { id: uid('pr'), deal_id: deal.id, partner_id: partner.rows[0].id, service, status: 'new', comment: req.body.comment || null, created_at: dateOffset(0) };
  await insert('partner_requests', request);
  res.status(201).json({ item: partnerRequestToApi(request) });
}));

router.get('/partner/requests/mine', authRequired, asyncHandler(async (req, res) => {
  const result = req.user.role === 'admin'
    ? await query('SELECT * FROM partner_requests ORDER BY created_at DESC')
    : req.user.role === 'partner'
      ? await query('SELECT * FROM partner_requests WHERE partner_id = $1 ORDER BY created_at DESC', [req.user.id])
      : await query('SELECT pr.* FROM partner_requests pr JOIN deals d ON d.id = pr.deal_id WHERE d.seller_id = $1 OR d.buyer_id = $1 ORDER BY pr.created_at DESC', [req.user.id]);
  const items = [];
  for (const request of result.rows) {
    const [dealResult, listingResult, clientResult, sellerResult] = await Promise.all([
      query('SELECT * FROM deals WHERE id = $1', [request.deal_id]),
      query('SELECT l.* FROM listings l JOIN deals d ON d.listing_id = l.id WHERE d.id = $1', [request.deal_id]),
      query('SELECT * FROM users WHERE id = (SELECT buyer_id FROM deals WHERE id = $1)', [request.deal_id]),
      query('SELECT * FROM users WHERE id = (SELECT seller_id FROM deals WHERE id = $1)', [request.deal_id]),
    ]);
    items.push({
      ...partnerRequestToApi(request),
      deal: dealToApi(dealResult.rows[0], []),
      listing: listingToApi(listingResult.rows[0]),
      client: userToApi(clientResult.rows[0]),
      seller: userToApi(sellerResult.rows[0]),
    });
  }
  res.json({ items, count: items.length });
}));

router.patch('/partner/requests/:id/status', authRequired, requireRole('partner'), asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM partner_requests WHERE id = $1', [req.params.id]);
  const request = result.rows[0];
  if (!request) return res.status(404).json({ error: 'Заявка не найдена' });
  if (request.partner_id !== req.user.id) return res.status(403).json({ error: 'Заявка принадлежит другому партнёру' });
  if (!['accepted', 'completed', 'rejected'].includes(req.body.status)) return res.status(400).json({ error: 'Некорректный статус' });
  await query('UPDATE partner_requests SET status = $1 WHERE id = $2', [req.body.status, request.id]);
  res.json({ item: partnerRequestToApi({ ...request, status: req.body.status }) });
}));

module.exports = router;
