const express = require('express');
const { query } = require('../db');
const { hashPassword, checkPassword, signToken, authRequired } = require('../auth');
const { userToApi } = require('../serializers');
const { asyncHandler, uid, dateOffset, insert } = require('../utils');

const router = express.Router();

router.post('/register', asyncHandler(async (req, res) => {
  const { role = 'individual', name, email, password, legalName, companyType, inn, phone } = req.body;
  if (!['company', 'individual'].includes(role)) return res.status(400).json({ error: 'Некорректный тип аккаунта' });
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Укажите имя или название' });
  if (!email || !String(email).includes('@')) return res.status(400).json({ error: 'Укажите корректный email' });
  if (!password || String(password).length < 8) return res.status(400).json({ error: 'Пароль должен содержать не менее 8 символов' });
  const existing = await query('SELECT id FROM users WHERE email = $1', [String(email).toLowerCase()]);
  if (existing.rows[0]) return res.status(409).json({ error: 'Пользователь с таким email уже существует' });
  const user = {
    id: uid('u'), role, name: String(name).trim(), legal_name: legalName || name, display_name: role === 'company' ? `${companyType || 'Прочая'} компания` : name,
    company_type: role === 'company' ? companyType || 'Прочая' : null, region: 'Рыбинск', public_id: Math.floor(1000 + Math.random() * 9000), verified: 0, rating: 0, deals_count: 0,
    email: String(email).toLowerCase(), phone: phone || null, inn: inn || null, password_hash: hashPassword(password), package_key: null, package_status: 'none', package_expires: null, created_at: dateOffset(0),
  };
  await insert('users', user);
  res.status(201).json({ token: signToken(user), user: userToApi(user) });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const result = await query('SELECT * FROM users WHERE email = $1', [String(email || '').toLowerCase()]);
  const user = result.rows[0];
  if (!user || !checkPassword(String(password || ''), user.password_hash)) {
    return res.status(401).json({ error: 'Неверный email или пароль' });
  }
  res.json({ token: signToken(user), user: userToApi(user) });
}));

router.get('/me', authRequired, (req, res) => res.json({ user: userToApi(req.user) }));

module.exports = router;
