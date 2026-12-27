const crypto = require('crypto');

// Прототип отправки писем: SMTP не настроен, поэтому код только
// логируется на сервере и (в демо-режиме) возвращается в ответе API.
// TODO: подключить реальный SMTP (nodemailer) и убрать demoCode из ответа.

function generateVerificationCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashVerificationCode(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex');
}

function isDemoCodeEnabled() {
  if (process.env.EMAIL_DEMO_CODE !== undefined) return process.env.EMAIL_DEMO_CODE === 'true';
  return process.env.NODE_ENV !== 'production';
}

async function sendVerificationEmail(email, code) {
  // Заглушка: в production здесь будет отправка через SMTP.
  console.log(`[mailer:demo] verification code for ${email}: ${code}`);
  return { delivered: false, demo: true };
}

module.exports = { generateVerificationCode, hashVerificationCode, isDemoCodeEnabled, sendVerificationEmail };
