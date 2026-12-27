const express = require('express');
const { query } = require('../db');
const { authRequired, requireRole } = require('../auth');
const { partnerRequestToApi, dealToApi, listingToApi, userToApi } = require('../serializers');
const { asyncHandler, uid, dateOffset, insert, canAccessDeal } = require('../utils');

const router = express.Router();
const services = ['delivery', 'audit', 'instruction', 'selection'];

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_FILES_PER_DEAL = 10;
// Разрешённые типы: расширение -> MIME и обязательная сигнатура содержимого.
const FILE_TYPES = {
  pdf: { mime: 'application/pdf', signatures: [[0x25, 0x50, 0x44, 0x46]] },
  xls: { mime: 'application/vnd.ms-excel', signatures: [[0xd0, 0xcf, 0x11, 0xe0]] },
  doc: { mime: 'application/msword', signatures: [[0xd0, 0xcf, 0x11, 0xe0]] },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', signatures: [[0x50, 0x4b, 0x03, 0x04]] },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', signatures: [[0x50, 0x4b, 0x03, 0x04]] },
  jpg: { mime: 'image/jpeg', signatures: [[0xff, 0xd8, 0xff]] },
  jpeg: { mime: 'image/jpeg', signatures: [[0xff, 0xd8, 0xff]] },
  png: { mime: 'image/png', signatures: [[0x89, 0x50, 0x4e, 0x47]] },
};

function cleanFilename(name) {
  const base = String(name || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f"]/g, '').trim();
  return base.slice(0, 120);
}

function fileToApi(row) {
  return {
    id: row.id,
    dealId: row.deal_id,
    partnerRequestId: row.partner_request_id || null,
    filename: row.filename,
    mime: row.mime,
    size: Number(row.size),
    createdAt: row.created_at,
    downloadPath: `/api/files/${row.id}`,
  };
}

function matchesSignature(buffer, signatures) {
  return signatures.some(signature => signature.every((byte, index) => buffer[index] === byte));
}

router.post('/deals/:dealId/partner-requests', authRequired, asyncHandler(async (req, res) => {
  const dealResult = await query('SELECT * FROM deals WHERE id = $1', [req.params.dealId]);
  const deal = dealResult.rows[0];
  if (!deal) return res.status(404).json({ error: 'Сделка не найдена' });
  if (!canAccessDeal(req.user, deal)) return res.status(403).json({ error: 'Нет доступа к сделке' });
  const service = req.body.service || 'delivery';
  if (!services.includes(service)) return res.status(400).json({ error: 'Некорректная услуга' });
  const partner = await query("SELECT id FROM users WHERE role = 'partner' ORDER BY created_at ASC LIMIT 1");
  if (!partner.rows[0]) return res.status(400).json({ error: 'Партнёр не найден' });
  const fileIds = Array.isArray(req.body.fileIds) ? [...new Set(req.body.fileIds.map(String))] : [];
  if (fileIds.length > MAX_FILES_PER_DEAL) return res.status(400).json({ error: `Не больше ${MAX_FILES_PER_DEAL} файлов в заявке` });
  const attachable = [];
  for (const fileId of fileIds) {
    const found = await query('SELECT id FROM request_files WHERE id = $1 AND deal_id = $2 AND user_id = $3 AND partner_request_id IS NULL', [fileId, deal.id, req.user.id]);
    if (!found.rows[0]) return res.status(400).json({ error: 'Файл не найден или уже прикреплён к заявке' });
    attachable.push(fileId);
  }
  const request = { id: uid('pr'), deal_id: deal.id, partner_id: partner.rows[0].id, service, status: 'new', comment: req.body.comment || null, created_at: dateOffset(0) };
  await insert('partner_requests', request);
  for (const fileId of attachable) {
    await query('UPDATE request_files SET partner_request_id = $1 WHERE id = $2', [request.id, fileId]);
  }
  res.status(201).json({ item: partnerRequestToApi(request), fileIds: attachable });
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
    const files = await query('SELECT id, deal_id, partner_request_id, filename, mime, size, created_at FROM request_files WHERE partner_request_id = $1 ORDER BY created_at ASC', [request.id]);
    items.push({
      ...partnerRequestToApi(request),
      files: files.rows.map(fileToApi),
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

router.post('/deals/:dealId/files', authRequired, asyncHandler(async (req, res) => {
  const dealResult = await query('SELECT * FROM deals WHERE id = $1', [req.params.dealId]);
  const deal = dealResult.rows[0];
  if (!deal) return res.status(404).json({ error: 'Сделка не найдена' });
  if (!canAccessDeal(req.user, deal)) return res.status(403).json({ error: 'Нет доступа к сделке' });
  const filename = cleanFilename(req.body.filename);
  const extension = (filename.split('.').pop() || '').toLowerCase();
  const fileType = FILE_TYPES[extension];
  if (!filename || !fileType) return res.status(400).json({ error: 'Допустимы файлы PDF, XLS, XLSX, DOC, DOCX, JPG, PNG' });
  const encoded = String(req.body.data || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
  if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return res.status(400).json({ error: 'Некорректные данные файла' });
  const buffer = Buffer.from(encoded, 'base64');
  if (!buffer.length) return res.status(400).json({ error: 'Файл пустой' });
  if (buffer.length > MAX_FILE_BYTES) return res.status(400).json({ error: 'Файл больше 5 МБ' });
  if (!matchesSignature(buffer, fileType.signatures)) return res.status(400).json({ error: 'Содержимое файла не соответствует его типу' });
  const count = await query('SELECT COUNT(*) AS count FROM request_files WHERE deal_id = $1 AND user_id = $2 AND partner_request_id IS NULL', [deal.id, req.user.id]);
  if (Number(count.rows[0].count) >= MAX_FILES_PER_DEAL) return res.status(400).json({ error: `Не больше ${MAX_FILES_PER_DEAL} файлов для одной заявки` });
  const row = { id: uid('rf'), deal_id: deal.id, user_id: req.user.id, partner_request_id: null, filename, mime: fileType.mime, size: buffer.length, content: buffer.toString('base64'), created_at: dateOffset(0) };
  await insert('request_files', row);
  res.status(201).json({ item: fileToApi(row) });
}));

router.get('/deals/:dealId/files', authRequired, asyncHandler(async (req, res) => {
  const dealResult = await query('SELECT * FROM deals WHERE id = $1', [req.params.dealId]);
  const deal = dealResult.rows[0];
  if (!deal) return res.status(404).json({ error: 'Сделка не найдена' });
  if (!canAccessDeal(req.user, deal)) return res.status(403).json({ error: 'Нет доступа к сделке' });
  const files = await query('SELECT id, deal_id, partner_request_id, filename, mime, size, created_at FROM request_files WHERE deal_id = $1 ORDER BY created_at ASC', [deal.id]);
  res.json({ items: files.rows.map(fileToApi), count: files.rows.length });
}));

router.get('/files/:id', authRequired, asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM request_files WHERE id = $1', [req.params.id]);
  const file = result.rows[0];
  if (!file) return res.status(404).json({ error: 'Файл не найден' });
  let allowed = req.user.role === 'admin' || file.user_id === req.user.id;
  if (!allowed) {
    const dealResult = await query('SELECT * FROM deals WHERE id = $1', [file.deal_id]);
    allowed = canAccessDeal(req.user, dealResult.rows[0]);
  }
  if (!allowed && req.user.role === 'partner' && file.partner_request_id) {
    const requestResult = await query('SELECT partner_id FROM partner_requests WHERE id = $1', [file.partner_request_id]);
    allowed = requestResult.rows[0] && requestResult.rows[0].partner_id === req.user.id;
  }
  if (!allowed) return res.status(403).json({ error: 'Нет доступа к файлу' });
  const buffer = Buffer.from(file.content, 'base64');
  res.setHeader('Content-Type', file.mime);
  res.setHeader('Content-Length', buffer.length);
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(buffer);
}));

module.exports = router;
