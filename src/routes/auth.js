const express = require('express');
const { query } = require('../db');
const { hashPassword, checkPassword, signToken, authRequired } = require('../auth');
const { userToApi } = require('../serializers');
const { asyncHandler, uid, dateOffset, insert, now } = require('../utils');
const { generateVerificationCode, hashVerificationCode, isDemoCodeEnabled, sendVerificationEmail, isEmailVerificationRequired } = require('../mailer');

const router = express.Router();

async function issueVerificationCode(userId, email) {
  const code = generateVerificationCode();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  await query('DELETE FROM email_verifications WHERE user_id = $1', [userId]);
  await insert('email_verifications', {
    user_id: userId,
    code_hash: hashVerificationCode(code),
    expires_at: expiresAt,
    attempts: 0,
    created_at: now(),
  });
  let delivered = true;
  try {
    const result = await sendVerificationEmail(email, code);
    delivered = result.delivered !== false;
  } catch (error) {
    // Пользователь уже создан: не теряем регистрацию, он запросит код повторно.
    console.error('[mailer] failed to send verification email:', error.message);
    delivered = false;
  }
  return { code, delivered };
}

function verificationPayload({ code, delivered }) {
  const payload = { required: true, delivered };
  if (isDemoCodeEnabled()) payload.demoCode = code;
  return payload;
}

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
    email: String(email).toLowerCase(), email_verified: isEmailVerificationRequired() ? 0 : 1, phone: phone || null, inn: inn || null, password_hash: hashPassword(password), package_key: null, package_status: 'none', package_expires: null, created_at: dateOffset(0),
  };
  await insert('users', user);
  if (!isEmailVerificationRequired()) {
    return res.status(201).json({ token: signToken(user), user: userToApi(user), emailVerification: { required: false } });
  }
  const issued = await issueVerificationCode(user.id, user.email);
  res.status(201).json({
    token: signToken(user),
    user: userToApi(user),
    emailVerification: verificationPayload(issued),
  });
}));

router.post('/verify-email', asyncHandler(async (req, res) => {
  const { email, code } = req.body;
  if (!email || !code) return res.status(400).json({ error: 'Укажите email и код подтверждения' });
  const userResult = await query('SELECT * FROM users WHERE email = $1', [String(email).toLowerCase()]);
  const user = userResult.rows[0];
  if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
  if (Number(user.email_verified) === 1) return res.json({ token: signToken(user), user: userToApi(user), emailVerification: { required: false } });
  const verificationResult = await query('SELECT * FROM email_verifications WHERE user_id = $1', [user.id]);
  const verification = verificationResult.rows[0];
  if (!verification) return res.status(400).json({ error: 'Код не найден. Запросите новый код' });
  if (new Date(verification.expires_at).getTime() < Date.now()) return res.status(400).json({ error: 'Срок действия кода истёк. Запросите новый код' });
  if (Number(verification.attempts) >= 5) return res.status(429).json({ error: 'Слишком много попыток. Запросите новый код' });
  if (hashVerificationCode(String(code).trim()) !== verification.code_hash) {
    await query('UPDATE email_verifications SET attempts = attempts + 1 WHERE user_id = $1', [user.id]);
    return res.status(400).json({ error: 'Неверный код подтверждения' });
  }
  await query('UPDATE users SET email_verified = 1 WHERE id = $1', [user.id]);
  await query('DELETE FROM email_verifications WHERE user_id = $1', [user.id]);
  const updated = (await query('SELECT * FROM users WHERE id = $1', [user.id])).rows[0];
  res.json({ token: signToken(updated), user: userToApi(updated), emailVerification: { required: false } });
}));

router.post('/resend-verification', asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (!email || !String(email).includes('@')) return res.status(400).json({ error: 'Укажите корректный email' });
  const userResult = await query('SELECT * FROM users WHERE email = $1', [String(email).toLowerCase()]);
  const user = userResult.rows[0];
  if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
  if (Number(user.email_verified) === 1 || !isEmailVerificationRequired()) return res.json({ emailVerification: { required: false } });
  const issued = await issueVerificationCode(user.id, user.email);
  res.json({ emailVerification: verificationPayload(issued) });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const result = await query('SELECT * FROM users WHERE email = $1', [String(email || '').toLowerCase()]);
  const user = result.rows[0];
  if (!user || !checkPassword(String(password || ''), user.password_hash)) {
    return res.status(401).json({ error: 'Неверный email или пароль' });
  }
  const needsVerification = isEmailVerificationRequired() && Number(user.email_verified) !== 1;
  res.json({
    token: signToken(user),
    user: userToApi(user),
    emailVerification: needsVerification ? { required: true } : { required: false },
  });
}));

router.get('/me', authRequired, (req, res) => res.json({ user: userToApi(req.user) }));

module.exports = router;
