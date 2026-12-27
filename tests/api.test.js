process.env.DATABASE_URL = '';
process.env.JWT_SECRET = 'test-secret-not-for-production';
process.env.CORS_ORIGIN = '*';

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { app, ready } = require('../src/app');

test.before(async () => { await ready; });

test('health check', async () => {
  const response = await request(app).get('/api/health').expect(200);
  assert.equal(response.body.status, 'ok');
});

test('register and login', async () => {
  const email = `test_${Date.now()}@example.ru`;
  const registered = await request(app).post('/api/auth/register').send({ role: 'individual', name: 'Тестовый Пользователь', email, password: 'password123' }).expect(201);
  assert.equal(registered.body.user.email, email);
  assert.ok(registered.body.token);
  const login = await request(app).post('/api/auth/login').send({ email, password: 'password123' }).expect(200);
  assert.ok(login.body.token);
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`).expect(200);
});

test('catalog filters', async () => {
  const response = await request(app).get('/api/listings?type=rent&q=экскаватор').expect(200);
  assert.equal(response.body.count, 1);
  assert.equal(response.body.items[0].id, 'l1');
});

test('catalog filters by location', async () => {
  const response = await request(app).get('/api/listings?location=Ярославль&q=Токарный').expect(200);
  assert.equal(response.body.count, 1);
  assert.equal(response.body.items[0].id, 'l2');
  assert.equal(response.body.items[0].location, 'Ярославль');
});

test('company publishes and admin moderates', async () => {
  await request(app).post('/api/listings').send({ title: 'Без авторизации' }).expect(401);
  const companyLogin = await request(app).post('/api/auth/login').send({ email: 'company@demo.ru', password: 'demo1234' }).expect(200);
  const token = companyLogin.body.token;
  const published = await request(app).post('/api/listings').set('Authorization', `Bearer ${token}`).send({
    type: 'sale', category: 'Строительная техника', title: 'Тестовый API погрузчик', description: 'Проверка backend API', condition: 'Б/у', price: 123000, location: 'Тутаев', specs: { year: '2020' },
  }).expect(201);
  assert.equal(published.body.item.status, 'pending');
  assert.equal(published.body.item.location, 'Тутаев');
  const adminLogin = await request(app).post('/api/auth/login').send({ email: 'admin@demo.ru', password: 'demo1234' }).expect(200);
  await request(app).patch(`/api/admin/listings/${published.body.item.id}/moderate`).set('Authorization', `Bearer ${adminLogin.body.token}`).send({ status: 'active' }).expect(200);
  const catalog = await request(app).get(`/api/listings/${published.body.item.id}`).expect(200);
  assert.equal(catalog.body.item.status, 'active');
});

test('materials are ordinary listings without equipment instructions or documents', async () => {
  const companyLogin = await request(app).post('/api/auth/login').send({ email: 'company@demo.ru', password: 'demo1234' }).expect(200);
  const published = await request(app).post('/api/listings').set('Authorization', `Bearer ${companyLogin.body.token}`).send({
    type: 'sale', category: 'Материалы', subcategory: 'Текстиль', title: 'Тестовая ткань для спецодежды', description: 'Обычное объявление о материале', condition: 'Новое', price: 18500, location: 'Рыбинск', specs: { materialType: 'Ткань', composition: '100% хлопок' }, instruction: true, docs: true,
  }).expect(201);
  assert.equal(published.body.item.category, 'Материалы');
  assert.equal(published.body.item.instruction, false);
  assert.equal(published.body.item.docs, false);
  const adminLogin = await request(app).post('/api/auth/login').send({ email: 'admin@demo.ru', password: 'demo1234' }).expect(200);
  await request(app).patch(`/api/admin/listings/${published.body.item.id}/moderate`).set('Authorization', `Bearer ${adminLogin.body.token}`).send({ status: 'active' }).expect(200);
  const catalog = await request(app).get('/api/listings?category=Материалы&q=Тестовая').expect(200);
  assert.equal(catalog.body.count, 1);
  assert.equal(catalog.body.items[0].title, 'Тестовая ткань для спецодежды');
});

test('purchase request creates a sale deal with the responder as seller', async () => {
  const buyerLogin = await request(app).post('/api/auth/login').send({ email: 'company@demo.ru', password: 'demo1234' }).expect(200);
  const published = await request(app).post('/api/listings').set('Authorization', `Bearer ${buyerLogin.body.token}`).send({
    type: 'purchase', category: 'Строительная техника', subcategory: 'Погрузчики', title: 'Нужен вилочный погрузчик', description: 'Ищем погрузчик для склада', condition: 'Б/у', price: 200000, location: 'Рыбинск', specs: { manufacturer: 'Toyota' },
  }).expect(201);
  assert.equal(published.body.item.type, 'purchase');
  assert.equal(published.body.item.rentPeriod, null);
  assert.equal(published.body.item.deposit, null);
  const adminLogin = await request(app).post('/api/auth/login').send({ email: 'admin@demo.ru', password: 'demo1234' }).expect(200);
  await request(app).patch(`/api/admin/listings/${published.body.item.id}/moderate`).set('Authorization', `Bearer ${adminLogin.body.token}`).send({ status: 'active' }).expect(200);
  const sellerLogin = await request(app).post('/api/auth/login').send({ email: 'metal@demo.ru', password: 'demo1234' }).expect(200);
  const response = await request(app).post('/api/deals').set('Authorization', `Bearer ${sellerLogin.body.token}`).send({ listingId: published.body.item.id }).expect(201);
  assert.equal(response.body.item.type, 'sale');
  assert.equal(response.body.item.sellerId, 'u_company2');
  assert.equal(response.body.item.buyerId, 'u_company');
  assert.equal(response.body.item.listing.type, 'purchase');
  assert.equal(response.body.item.rental, null);
  const sellerDeals = await request(app).get('/api/deals/mine').set('Authorization', `Bearer ${sellerLogin.body.token}`).expect(200);
  assert.ok(sellerDeals.body.items.some(item => item.id === response.body.item.id));
});

test('demo company can create a deal and send a message', async () => {
  const login = await request(app).post('/api/auth/login').send({ email: 'company@demo.ru', password: 'demo1234' }).expect(200);
  const token = login.body.token;
  const deal = await request(app).post('/api/deals').set('Authorization', `Bearer ${token}`).send({ listingId: 'l2' }).expect(201);
  assert.equal(deal.body.item.listingId, 'l2');
  assert.equal(deal.body.item.listing.id, 'l2');
  assert.ok(Array.isArray(deal.body.item.messages));
  const message = await request(app).post(`/api/deals/${deal.body.item.id}/messages`).set('Authorization', `Bearer ${token}`).send({ text: 'Тестовое сообщение API' }).expect(201);
  assert.equal(message.body.item.text, 'Тестовое сообщение API');
});

test('public users do not expose contact details or company requisites', async () => {
  const response = await request(app).get('/api/users/public').expect(200);
  assert.ok(response.body.items.length > 0);
  for (const user of response.body.items) {
    for (const field of ['email', 'phone', 'inn', 'legalName', 'passwordHash']) {
      assert.equal(Object.hasOwn(user, field), false, `${field} must not be public`);
    }
  }
  const company = response.body.items.find(user => user.id === 'u_company');
  assert.equal(company.name, 'Строительная компания');
  assert.equal(company.legalName, undefined);
});

test('seed contains the corrected listing condition', async () => {
  const response = await request(app).get('/api/listings/l5').expect(200);
  assert.equal(response.body.item.condition, 'После ремонта');
});

test('demo seed includes companies, users, materials and purchase listings', async () => {
  const users = await request(app).get('/api/users/public').expect(200);
  assert.ok(users.body.items.some(user => user.id === 'u_company4' && user.displayName === 'СтройМаркет'));
  assert.ok(users.body.items.some(user => user.id === 'u_company5' && user.displayName === 'МеталлСнаб'));
  assert.ok(users.body.items.some(user => user.id === 'u_individual2' && user.name === 'Мария Соколова'));

  const materials = await request(app).get('/api/listings?category=Материалы&type=sale').expect(200);
  assert.ok(materials.body.items.some(item => item.id === 'l10' && item.title === 'Ткань для спецодежды'));
  assert.ok(materials.body.items.some(item => item.id === 'l12' && item.title === 'Металлический лист 2 мм'));
  assert.equal(materials.body.items.some(item => item.instruction || item.docs), false);

  const purchases = await request(app).get('/api/listings?type=purchase').expect(200);
  assert.ok(purchases.body.items.some(item => item.id === 'l11'));
  assert.ok(purchases.body.items.some(item => item.id === 'l14'));
  const materialRent = await request(app).get('/api/listings?category=Материалы&type=rent').expect(200);
  assert.equal(materialRent.body.count, 0);
});

test('rental payment changes the API state', async () => {
  const login = await request(app).post('/api/auth/login').send({ email: 'company@demo.ru', password: 'demo1234' }).expect(200);
  const token = login.body.token;
  const rentals = await request(app).get('/api/rentals/mine').set('Authorization', `Bearer ${token}`).expect(200);
  const rental = rentals.body.items.find(item => item.id === 'd1');
  assert.ok(rental, 'seed rental must be available');
  assert.equal(rental.rental.paymentStatus, 'pending');
  const paid = await request(app).post('/api/rentals/d1/pay').set('Authorization', `Bearer ${token}`).expect(200);
  assert.equal(paid.body.item.rental.paymentStatus, 'paid');
});

test('admin verifies a pending company', async () => {
  const login = await request(app).post('/api/auth/login').send({ email: 'admin@demo.ru', password: 'demo1234' }).expect(200);
  const token = login.body.token;
  const verified = await request(app).patch('/api/admin/users/u_newco/verify').set('Authorization', `Bearer ${token}`).expect(200);
  assert.equal(verified.body.item.verified, true);
  const overview = await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${token}`).expect(200);
  assert.equal(overview.body.pendingUsers.some(user => user.id === 'u_newco'), false);
});

test('admin cleans up unverified accounts without history and protects active users', async () => {
  const previousVerification = process.env.EMAIL_VERIFICATION;
  process.env.EMAIL_VERIFICATION = 'true';
  const adminLogin = await request(app).post('/api/auth/login').send({ email: 'admin@demo.ru', password: 'demo1234' }).expect(200);
  const adminAuth = `Bearer ${adminLogin.body.token}`;
  const junkEmail = `junk_${Date.now()}@example.ru`;
  await request(app).post('/api/auth/register').send({ role: 'individual', name: 'Мусор', email: junkEmail, password: 'password123' }).expect(201);

  const preview = await request(app).post('/api/admin/users/cleanup').set('Authorization', adminAuth).send({}).expect(200);
  assert.equal(preview.body.dryRun, true);
  const junk = preview.body.items.find(item => item.email === junkEmail);
  assert.ok(junk, 'junk account must be listed in preview');

  const removed = await request(app).post('/api/admin/users/cleanup').set('Authorization', adminAuth).send({ dryRun: false }).expect(200);
  assert.ok(removed.body.items.some(item => item.email === junkEmail));
  await request(app).delete(`/api/admin/users/${junk.id}`).set('Authorization', adminAuth).expect(404);

  // Пользователь с объявлением (демо-компания) удаляться не должен.
  const companyUser = await request(app).post('/api/auth/login').send({ email: 'company@demo.ru', password: 'demo1234' }).expect(200);
  const blocked = await request(app).delete(`/api/admin/users/${companyUser.body.user.id}`).set('Authorization', adminAuth).expect(409);
  assert.match(blocked.body.error, /Удаление запрещено/);

  // Администратор и сам себя удалить не может.
  await request(app).delete(`/api/admin/users/${adminLogin.body.user.id}`).set('Authorization', adminAuth).expect(400);
  process.env.EMAIL_VERIFICATION = previousVerification;
});

test('non-admin cannot use cleanup or delete users', async () => {
  const login = await request(app).post('/api/auth/login').send({ email: 'individual@demo.ru', password: 'demo1234' }).expect(200);
  await request(app).post('/api/admin/users/cleanup').set('Authorization', `Bearer ${login.body.token}`).send({}).expect(403);
  await request(app).delete('/api/admin/users/u_newco').set('Authorization', `Bearer ${login.body.token}`).expect(403);
});

test('audit files: upload, attach to partner request, download with access checks', async () => {
  const login = await request(app).post('/api/auth/login').send({ email: 'company@demo.ru', password: 'demo1234' }).expect(200);
  const token = login.body.token;
  const deal = await request(app).post('/api/deals').set('Authorization', `Bearer ${token}`).send({ listingId: 'l2' });
  assert.ok([200, 201].includes(deal.status));
  const dealId = deal.body.item.id;
  const pdf = Buffer.from('%PDF-1.4 test audit document').toString('base64');
  const uploaded = await request(app).post(`/api/deals/${dealId}/files`).set('Authorization', `Bearer ${token}`).send({ filename: 'Отчёт.pdf', data: pdf }).expect(201);
  const fileId = uploaded.body.item.id;
  assert.equal(uploaded.body.item.mime, 'application/pdf');
  // Неверная сигнатура: файл .pdf без содержимого PDF
  await request(app).post(`/api/deals/${dealId}/files`).set('Authorization', `Bearer ${token}`).send({ filename: 'fake.pdf', data: Buffer.from('plain text').toString('base64') }).expect(400);
  // Неподдерживаемое расширение
  await request(app).post(`/api/deals/${dealId}/files`).set('Authorization', `Bearer ${token}`).send({ filename: 'script.exe', data: pdf }).expect(400);
  const created = await request(app).post(`/api/deals/${dealId}/partner-requests`).set('Authorization', `Bearer ${token}`).send({ service: 'audit', comment: 'Тест', fileIds: [fileId] }).expect(201);
  assert.deepEqual(created.body.fileIds, [fileId]);
  // Файл уже прикреплён: повторная привязка запрещена
  await request(app).post(`/api/deals/${dealId}/partner-requests`).set('Authorization', `Bearer ${token}`).send({ service: 'audit', fileIds: [fileId] }).expect(400);
  const list = await request(app).get(`/api/deals/${dealId}/files`).set('Authorization', `Bearer ${token}`).expect(200);
  assert.equal(list.body.items.find(item => item.id === fileId).partnerRequestId, created.body.item.id);
  const download = await request(app).get(`/api/files/${fileId}`).set('Authorization', `Bearer ${token}`).buffer(true).parse((res, cb) => { const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(200);
  assert.equal(download.body.toString(), '%PDF-1.4 test audit document');
  await request(app).get(`/api/files/${fileId}`).set('Authorization', `Bearer ${(await request(app).post('/api/auth/login').send({ email: 'individual@demo.ru', password: 'demo1234' })).body.token}`).expect(403);
});

test('paid promotion demo: owner activates, promoted listings come first, others are refused', async () => {
  const owner = (await request(app).post('/api/auth/login').send({ email: 'company@demo.ru', password: 'demo1234' }).expect(200)).body.token;
  const other = (await request(app).post('/api/auth/login').send({ email: 'metal@demo.ru', password: 'demo1234' }).expect(200)).body.token;
  await request(app).post('/api/listings/l1/promotion').set('Authorization', `Bearer ${other}`).send({ plan: '7d' }).expect(403);
  const buyer = (await request(app).post('/api/auth/login').send({ email: 'buyer@demo.ru', password: 'demo1234' }).expect(200)).body.token;
  await request(app).post('/api/listings/l11/promotion').set('Authorization', `Bearer ${buyer}`).send({ plan: '7d' }).expect(400);
  await request(app).post('/api/listings/l1/promotion').set('Authorization', `Bearer ${owner}`).send({ plan: '1y' }).expect(400);
  const promoted = await request(app).post('/api/listings/l1/promotion').set('Authorization', `Bearer ${owner}`).send({ plan: '7d' }).expect(200);
  assert.equal(promoted.body.item.promoted, true);
  assert.ok(promoted.body.item.promotedUntil);
  const catalog = await request(app).get('/api/listings').expect(200);
  assert.equal(catalog.body.items[0].id, 'l1');
  assert.equal(catalog.body.items[0].promoted, true);
});
