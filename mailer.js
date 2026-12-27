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

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function isDemoCodeEnabled() {
  if (process.env.EMAIL_DEMO_CODE !== undefined) return process.env.EMAIL_DEMO_CODE === 'true';
  // Без SMTP код можно показать только вне production; с SMTP — никогда по умолчанию.
  return !smtpConfigured() && process.env.NODE_ENV !== 'production';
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

module.exports = { generateVerificationCode, hashVerificationCode, isDemoCodeEnabled, sendVerificationEmail, smtpConfigured };
