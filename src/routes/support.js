const express = require('express');
const { query } = require('../db');
const { authRequired, requireRole } = require('../auth');
const { asyncHandler, uid, now, insert } = require('../utils');

const router = express.Router();

const TOPICS = ['order', 'account', 'listing', 'payment', 'other'];
const STATUSES = ['new', 'in_progress', 'closed'];

function ticketToApi(ticket) {
  return {
    id: ticket.id,
    userId: ticket.user_id,
    name: ticket.name,
    email: ticket.email,
    topic: ticket.topic,
    message: ticket.message,
    status: ticket.status,
    createdAt: ticket.created_at,
  };
}

router.post('/tickets', asyncHandler(async (req, res) => {
  const { name, email, topic = 'other', message } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Укажите имя' });
  if (!email || !String(email).includes('@')) return res.status(400).json({ error: 'Укажите корректный email' });
  if (!TOPICS.includes(topic)) return res.status(400).json({ error: 'Некорректная тема обращения' });
  const cleanMessage = String(message || '').trim();
  if (cleanMessage.length < 10) return res.status(400).json({ error: 'Сообщение должно содержать не менее 10 символов' });
  if (cleanMessage.length > 2000) return res.status(400).json({ error: 'Сообщение слишком длинное (максимум 2000 символов)' });
  let userId = null;
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    try {
      const jwt = require('jsonwebtoken');
      const config = require('../config');
      const payload = jwt.verify(header.slice(7), config.jwtSecret);
      const userResult = await query('SELECT id FROM users WHERE id = $1', [payload.sub]);
      if (userResult.rows[0]) userId = userResult.rows[0].id;
    } catch (error) {
      // Гостевой тикет без валидного токена — допустим.
    }
  }
  const ticket = {
    id: uid('t'), user_id: userId, name: String(name).trim(), email: String(email).toLowerCase(),
    topic, message: cleanMessage, status: 'new', created_at: now(),
  };
  await insert('support_tickets', ticket);
  res.status(201).json({ item: ticketToApi(ticket) });
}));

router.get('/tickets', authRequired, requireRole('admin'), asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM support_tickets ORDER BY created_at DESC');
  res.json({ items: result.rows.map(ticketToApi), count: result.rows.length });
}));

router.patch('/tickets/:id/status', authRequired, requireRole('admin'), asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM support_tickets WHERE id = $1', [req.params.id]);
  const ticket = result.rows[0];
  if (!ticket) return res.status(404).json({ error: 'Обращение не найдено' });
  if (!STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Некорректный статус' });
  await query('UPDATE support_tickets SET status = $1 WHERE id = $2', [req.body.status, ticket.id]);
  res.json({ item: ticketToApi({ ...ticket, status: req.body.status }) });
}));

module.exports = router;
