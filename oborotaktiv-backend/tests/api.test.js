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

test('company publishes and admin moderates', async () => {
  await request(app).post('/api/listings').send({ title: 'Без авторизации' }).expect(401);
  const companyLogin = await request(app).post('/api/auth/login').send({ email: 'company@demo.ru', password: 'demo1234' }).expect(200);
  const token = companyLogin.body.token;
  const published = await request(app).post('/api/listings').set('Authorization', `Bearer ${token}`).send({
    type: 'sale', category: 'Строительная техника', title: 'Тестовый API погрузчик', description: 'Проверка backend API', condition: 'Б/у', price: 123000, specs: { year: '2020' },
  }).expect(201);
  assert.equal(published.body.item.status, 'pending');
  const adminLogin = await request(app).post('/api/auth/login').send({ email: 'admin@demo.ru', password: 'demo1234' }).expect(200);
  await request(app).patch(`/api/admin/listings/${published.body.item.id}/moderate`).set('Authorization', `Bearer ${adminLogin.body.token}`).send({ status: 'active' }).expect(200);
  const catalog = await request(app).get(`/api/listings/${published.body.item.id}`).expect(200);
  assert.equal(catalog.body.item.status, 'active');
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
