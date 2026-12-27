const crypto = require('crypto');
const nodemailer = require('nodemailer');

// Отправка писем через SMTP.
// Настройки берутся из переменных окружения (Render → Environment):
//   SMTP_HOST      например smtp.mail.ru
//   SMTP_PORT      465 (SSL) или 587 (STARTTLS)
//   SMTP_USER      полный адрес почтового ящика, например info@your-domain.ru
//   SMTP_PASS      пароль для внешних приложений (не основной пароль от почты)
//   SMTP_FROM      адрес отправителя, по умолчанию SMTP_USER
//   EMAIL_DEMO_CODE  не задавать или false в production

function generateVerificationCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashVerificationCode(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex');
}

// Подтверждение email можно выключить переменной EMAIL_VERIFICATION=false (пока нет почты с доменом).
// По умолчанию подтверждение включено.
function isEmailVerificationRequired() {
  return process.env.EMAIL_VERIFICATION !== 'false';
}

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

// Основной способ в production: Brevo через HTTP API. Нужен только подтверждённый
// отправитель-адрес (свой ящик), домен не требуется. SMTP-порты на Render часто заблокированы.
function brevoConfigured() {
  return Boolean(process.env.BREVO_API_KEY);
}

// Запасной вариант: Resend (без подтверждённого домена пишет только владельцу аккаунта).
function resendConfigured() {
  return Boolean(process.env.RESEND_API_KEY);
}

function emailConfigured() {
  return brevoConfigured() || resendConfigured() || smtpConfigured();
}

function fromAddress() {
  return process.env.MAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USER || 'onboarding@resend.dev';
}

function verificationText(code) {
  return `Ваш код подтверждения: ${code}\n\nКод действителен 15 минут. Если вы не регистрировались на ОборотАКТИВ, просто проигнорируйте это письмо.`;
}

async function sendViaBrevo(email, code) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'ОборотАКТИВ', email: fromAddress() },
      to: [{ email }],
      subject: 'Код подтверждения email — ОборотАКТИВ',
      textContent: verificationText(code),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Brevo API ${response.status}: ${body.slice(0, 300)}`);
  }
  return { delivered: true, demo: false, provider: 'brevo' };
}

function isDemoCodeEnabled() {
  if (process.env.EMAIL_DEMO_CODE !== undefined) return process.env.EMAIL_DEMO_CODE === 'true';
  // Без настроенной почты код можно показать только вне production.
  return !emailConfigured() && process.env.NODE_ENV !== 'production';
}

async function sendViaResend(email, code) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: `ОборотАКТИВ <${fromAddress()}>`,
      to: [email],
      subject: 'Код подтверждения email — ОборотАКТИВ',
      text: `Ваш код подтверждения: ${code}\n\nКод действителен 15 минут. Если вы не регистрировались на ОборотАКТИВ, просто проигнорируйте это письмо.`,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Resend API ${response.status}: ${body.slice(0, 300)}`);
  }
  return { delivered: true, demo: false, provider: 'resend' };
}

let transporter = null;
function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
}

async function sendVerificationEmail(email, code) {
  if (brevoConfigured()) return sendViaBrevo(email, code);
  if (resendConfigured()) return sendViaResend(email, code);
  if (!smtpConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw Object.assign(new Error('Email service is not configured'), { status: 503 });
    }
    console.log(`[mailer:demo] verification code for ${email}: ${code}`);
    return { delivered: false, demo: true };
  }
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await getTransporter().sendMail({
    from: `ОборотАКТИВ <${from}>`,
    to: email,
    subject: 'Код подтверждения email — ОборотАКТИВ',
    text: `Ваш код подтверждения: ${code}\n\nКод действителен 15 минут. Если вы не регистрировались на ОборотАКТИВ, просто проигнорируйте это письмо.`,
  });
  return { delivered: true, demo: false };
}

module.exports = { isEmailVerificationRequired, generateVerificationCode, hashVerificationCode, isDemoCodeEnabled, sendVerificationEmail, smtpConfigured, resendConfigured, brevoConfigured, emailConfigured };
