const express = require('express');
const { query } = require('../db');
const { authRequired, requireRole } = require('../auth');
const { tariffToApi, userToApi } = require('../serializers');
const { asyncHandler, uid, dateOffset, insert } = require('../utils');

const router = express.Router();

router.get('/tariffs', asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM tariffs ORDER BY package_key');
  res.json({ items: result.rows.map(tariffToApi) });
}));

router.get('/payments/mine', authRequired, asyncHandler(async (req, res) => {
  const result = req.user.role === 'admin'
    ? await query('SELECT * FROM payments ORDER BY created_at DESC')
    : await query('SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC', [req.user.id]);
  const items = result.rows.map(payment => ({ id: payment.id, userId: payment.user_id, package: payment.package_key, amount: payment.amount === null ? null : Number(payment.amount), status: payment.status, createdAt: payment.created_at }));
  res.json({ items, count: items.length });
}));

router.post('/packages/activate', authRequired, requireRole('company'), asyncHandler(async (req, res) => {
  if (!req.user.verified) return res.status(403).json({ error: 'Сначала подтвердите компанию' });
  const key = req.body.packageKey;
  const tariff = await query('SELECT * FROM tariffs WHERE package_key = $1', [key]);
  if (!tariff.rows[0]) return res.status(400).json({ error: 'Пакет не найден' });
  const expires = dateOffset(30);
  await query('UPDATE users SET package_key = $1, package_status = $2, package_expires = $3 WHERE id = $4', [key, 'active', expires, req.user.id]);
  await insert('payments', { id: uid('pay_demo'), user_id: req.user.id, package_key: key, amount: null, status: 'demo', created_at: dateOffset(0) });
  const user = await query('SELECT * FROM users WHERE id = $1', [req.user.id]);
  res.json({ item: userToApi(user.rows[0]), message: 'Демо-пакет активирован без реальной оплаты' });
}));

module.exports = router;
