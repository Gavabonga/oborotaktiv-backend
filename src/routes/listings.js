const express = require('express');
const { query } = require('../db');
const { authRequired, requireRole } = require('../auth');
const { isEmailVerificationRequired } = require('../mailer');
const { listingToApi } = require('../serializers');
const { asyncHandler, uid, dateOffset, insert } = require('../utils');

const router = express.Router();

router.get('/', asyncHandler(async (req, res) => {
  const { q = '', type = '', category = '', condition = '', location = '', minPrice, maxPrice, sort = 'date' } = req.query;
  const clauses = ["status = 'active'"];
  const params = [];
  const addParam = value => { params.push(value); return `$${params.length}`; };
  if (q) {
    const param = addParam(`%${String(q).toLowerCase()}%`);
    clauses.push(`(LOWER(title) LIKE ${param} OR LOWER(description) LIKE ${param} OR LOWER(category) LIKE ${param} OR LOWER(subcategory) LIKE ${param})`);
  }
  if (type) clauses.push(`type = ${addParam(type)}`);
  if (category) clauses.push(`category = ${addParam(category)}`);
  if (condition) clauses.push(`condition = ${addParam(condition)}`);
  const cleanLocation = String(location).trim();
  if (cleanLocation) clauses.push(`LOWER(location) = LOWER(${addParam(cleanLocation)})`);
  if (minPrice !== undefined && minPrice !== '') clauses.push(`price >= ${addParam(Number(minPrice))}`);
  if (maxPrice !== undefined && maxPrice !== '') clauses.push(`price <= ${addParam(Number(maxPrice))}`);
  const order = sort === 'price-asc' ? 'price ASC' : sort === 'price-desc' ? 'price DESC' : 'created_at DESC';
  const result = await query(`SELECT * FROM listings WHERE ${clauses.join(' AND ')} ORDER BY ${order}`, params);
  // Продвигаемые объявления показываются первыми; порядок внутри групп сохраняется.
  const items = result.rows.map(listingToApi).sort((a, b) => Number(b.promoted) - Number(a.promoted));
  res.json({ items, count: items.length });
}));

router.get('/mine', authRequired, asyncHandler(async (req, res) => {
  const result = req.user.role === 'admin'
    ? await query('SELECT * FROM listings ORDER BY created_at DESC')
    : await query('SELECT * FROM listings WHERE owner_id = $1 ORDER BY created_at DESC', [req.user.id]);
  res.json({ items: result.rows.map(listingToApi), count: result.rows.length });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM listings WHERE id = $1', [req.params.id]);
  if (!result.rows[0]) return res.status(404).json({ error: 'Объявление не найдено' });
  res.json({ item: listingToApi(result.rows[0]) });
}));

router.post('/', authRequired, requireRole('company'), asyncHandler(async (req, res) => {
  const user = req.user;
  if (isEmailVerificationRequired() && Number(user.email_verified) !== 1) return res.status(403).json({ error: 'Сначала подтвердите email', requiresEmailVerification: true });
  if (!user.verified) return res.status(403).json({ error: 'Сначала подтвердите компанию' });
  if (!user.package_key || user.package_status !== 'active') return res.status(403).json({ error: 'Нужен активный пакет' });
  const tariff = await query('SELECT * FROM tariffs WHERE package_key = $1', [user.package_key]);
  if (!tariff.rows[0]) return res.status(400).json({ error: 'Тариф не найден' });
  const used = await query("SELECT COUNT(*) AS count FROM listings WHERE owner_id = $1 AND status IN ('active', 'pending')", [user.id]);
  if (Number(used.rows[0].count) >= tariff.rows[0].listings_limit) return res.status(409).json({ error: 'Лимит пакета исчерпан' });
  const { type = 'sale', category, subcategory, title, description, condition = 'Б/у', specs = {}, price, rentPeriod, deposit, location = 'Рыбинск', delivery = false, instruction = false, docs = false } = req.body;
  const isMaterial = category === 'Материалы';
  if (!category || !title || !description || price === undefined) return res.status(400).json({ error: 'Заполните обязательные поля' });
  const cleanLocation = String(location || 'Рыбинск').trim();
  if (!cleanLocation) return res.status(400).json({ error: 'Укажите город' });
  const listing = {
    id: uid('l'), owner_id: user.id, type, category, subcategory: subcategory || null, title: String(title).trim(), description: String(description).trim(), condition,
    specs: JSON.stringify(specs), price: Number(price), rent_period: type === 'rent' ? rentPeriod || 'мес.' : null, deposit: type === 'purchase' ? null : deposit === undefined ? null : Number(deposit), location: cleanLocation,
    delivery: delivery ? 1 : 0, photo_count: 3, video: 0, instruction: !isMaterial && instruction ? 1 : 0, docs: !isMaterial && docs ? 1 : 0, status: 'pending', created_at: dateOffset(0),
  };
  await insert('listings', listing);
  res.status(201).json({ item: listingToApi(listing) });
}));

// Демо-продвижение: без оплаты, срок и цены пока заглушки (тарифы согласуются отдельно).
const PROMOTION_PLANS = { '7d': 7, '30d': 30 };

router.post('/:id/promotion', authRequired, asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM listings WHERE id = $1', [req.params.id]);
  const listing = result.rows[0];
  if (!listing) return res.status(404).json({ error: 'Объявление не найдено' });
  const isAdmin = req.user.role === 'admin';
  if (!isAdmin && listing.owner_id !== req.user.id) return res.status(403).json({ error: 'Недостаточно прав' });
  if (!isAdmin && isEmailVerificationRequired() && Number(req.user.email_verified) !== 1) return res.status(403).json({ error: 'Сначала подтвердите email', requiresEmailVerification: true });
  if (listing.status !== 'active') return res.status(400).json({ error: 'Продвигать можно только активное объявление' });
  if (listing.type === 'purchase') return res.status(400).json({ error: 'Заявки на покупку не продвигаются' });
  const days = PROMOTION_PLANS[req.body.plan];
  if (!days) return res.status(400).json({ error: 'Выберите срок продвижения: 7d или 30d' });
  const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  await query('UPDATE listings SET promoted_until = $1 WHERE id = $2', [until, listing.id]);
  res.json({ item: listingToApi({ ...listing, promoted_until: until }) });
}));

router.patch('/:id/status', authRequired, asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM listings WHERE id = $1', [req.params.id]);
  const listing = result.rows[0];
  if (!listing) return res.status(404).json({ error: 'Объявление не найдено' });
  const isAdmin = req.user.role === 'admin';
  const isOwner = listing.owner_id === req.user.id;
  if (!isAdmin && !isOwner) return res.status(403).json({ error: 'Недостаточно прав' });
  const status = req.body.status;
  if (isOwner && !isAdmin && status !== 'archived') return res.status(403).json({ error: 'Владелец может только архивировать объявление' });
  if (!['active', 'rejected', 'archived'].includes(status)) return res.status(400).json({ error: 'Некорректный статус' });
  await query('UPDATE listings SET status = $1 WHERE id = $2', [status, req.params.id]);
  res.json({ item: listingToApi({ ...listing, status }) });
}));

module.exports = router;
