const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadFrontend() {
  const element = () => ({
    innerHTML: '',
    classList: { toggle() {}, remove() {} },
    scrollTop: 0,
    scrollHeight: 0,
  });
  const context = {
    console,
    Date,
    Intl,
    URL,
    URLSearchParams,
    Blob,
    setTimeout,
    clearTimeout,
    localStorage: {
      getItem() { return null; },
      setItem() {},
      removeItem() {},
    },
    location: { hash: '#/home' },
    window: {
      OBOROTAKTIV_CONFIG: {},
      addEventListener() {},
      scrollTo() {},
    },
    document: {
      querySelector() { return element(); },
      querySelectorAll() { return []; },
      addEventListener() {},
      createElement() { return element(); },
      body: { appendChild() {} },
    },
  };
  vm.createContext(context);
  const source = fs.readFileSync(path.resolve(__dirname, '../../site/app.js'), 'utf8');
  vm.runInContext(source, context, { filename: 'site/app.js' });
  return context;
}

test('frontend merge keeps loaded messages when a related deal has an empty collection', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB();
    const before = getDeal('d1').messages.length;
    mergeApiRequest({
      id: 'pr_regression',
      dealId: 'd1',
      partnerId: 'u_partner',
      service: 'delivery',
      status: 'new',
      deal: { id: 'd1', listingId: 'l1', sellerId: 'u_company', buyerId: 'u_buyer', type: 'rent', status: 'active', createdAt: '2026-01-01', rental: null, messages: [] },
    });
    JSON.stringify({ before, after: getDeal('d1').messages.length, first: getDeal('d1').messages[0].text });
  `, context);
  const parsed = JSON.parse(result);
  assert.equal(parsed.before, 3);
  assert.equal(parsed.after, parsed.before, 'empty related response must not erase chat history');
  assert.match(parsed.first, /Сделка создана/);
});

test('frontend merge supports a newly created deal with no messages', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB();
    mergeApiDeal({ id: 'd_empty', listingId: 'l1', sellerId: 'u_company', buyerId: 'u_buyer', type: 'rent', status: 'new', createdAt: '2026-01-01', rental: null, messages: [] });
    JSON.stringify(getDeal('d_empty').messages);
  `, context);
  assert.deepEqual(JSON.parse(result), []);
});

test('frontend UX keeps verification copy, cabinet access and deal status responsive', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB();
    session = { userId: 'u_newco' };
    const verification = publishPage();
    session = { userId: 'u_company' };
    const deal = dealPage('d1');
    const navigation = header();
    JSON.stringify({ verification, deal, navigation });
  `, context);
  const parsed = JSON.parse(result);
  assert.match(parsed.verification, /ИНН, юридическое название компании и контактный email/);
  assert.doesNotMatch(parsed.verification, /documents/);
  assert.match(parsed.deal, /class="deal-layout"/);
  assert.doesNotMatch(parsed.deal, /grid-template-columns:minmax/);
  assert.match(parsed.deal, /Статус заказа/);
  assert.match(parsed.deal, /order-nav/);
  assert.match(parsed.deal, /order-finance/);
  assert.match(parsed.deal, /order-support/);
  assert.match(parsed.navigation, /cabinet-shortcut/);
  assert.match(parsed.navigation, /mobile-cabinet-link/);
  assert.match(parsed.navigation, /Мои заказы/);
});

test('audit request payload includes questionnaire, contacts and document links', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    const values = {
      service: 'audit', comment: 'Нужен срочный аудит',
      auditLocation: 'Рыбинск, ул. Тестовая, 1', auditDimensions: '1000 × 500 × 800 мм',
      auditPower: '11 кВт', auditContactName: 'Иван', auditEmail: 'ivan@example.ru',
      auditPhone: '+7 900 000-00-00', auditLinks: 'https://example.ru/audit.xlsx',
    };
    const data = { get(key) { return values[key] || ''; } };
    const valid = partnerRequestPayload(data);
    const missing = partnerRequestPayload({ get(key) { return key === 'service' ? 'audit' : ''; } });
    JSON.stringify({ valid, missing });
  `, context);
  const parsed = JSON.parse(result);
  assert.equal(parsed.valid.service, 'audit');
  assert.match(parsed.valid.comment, /Место установки/);
  assert.match(parsed.valid.comment, /Габариты: 1000/);
  assert.match(parsed.valid.comment, /Мощность: 11 кВт/);
  assert.match(parsed.valid.comment, /Email: ivan@example.ru/);
  assert.match(parsed.valid.comment, /Ссылки на документы: https:\/\/example.ru\/audit.xlsx/);
  assert.match(parsed.valid.comment, /Нужен срочный аудит/);
  assert.match(parsed.missing.error, /Заполните/);
});

test('frontend admin personal sections stay separate from the admin panel', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB();
    session = { userId: 'u_admin' };
    const pages = ['overview', 'listings', 'deals', 'rentals', 'chats', 'partners', 'payments', 'documents'].map(dashboardPage);
    const admin = adminPage();
    const navigation = header();
    JSON.stringify({ pages, admin, navigation });
  `, context);
  const parsed = JSON.parse(result);
  for (const page of parsed.pages) {
    assert.match(page, /Личный кабинет/);
    assert.match(page, /dashboard-layout/);
    assert.doesNotMatch(page, /Административная панель/);
    assert.match(page, /href="#\/admin"/);
  }
  assert.match(parsed.admin, /Административная панель/);
  assert.match(parsed.admin, /Личный кабинет/);
  assert.match(parsed.navigation, /Админ-панель/);
  assert.match(parsed.navigation, /href="#\/dashboard"/);
});

test('frontend catalog separates equipment, materials, instructions and documents', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB();
    db.listings.push({ id: 'material_demo', ownerId: 'u_company', type: 'sale', category: 'Материалы', subcategory: 'Текстиль', title: 'Ткань для спецодежды', description: 'Обычное объявление о ткани', condition: 'Новое', specs: { materialType: 'Ткань', composition: '100% хлопок' }, price: 18500, location: 'Рыбинск', delivery: false, photoCount: 3, video: false, instruction: false, docs: false, status: 'active', createdAt: today() });
    ui.filters = { ...defaultFilters(), section: 'materials' };
    const materials = catalogPage(['catalog', 'materials']);
    ui.filters = { ...defaultFilters(), section: 'equipment', location: 'Ярославль' };
    const equipment = catalogPage(['catalog', 'equipment']);
    const locations = locationOptions('Ярославль');
    const instructions = instructionsPage();
    const documents = documentsPage();
    const specialists = catalogPage(['catalog', 'specialists']);
    session = { userId: 'u_company' };
    const publish = publishPage();
    JSON.stringify({ materials, equipment, locations, instructions, documents, specialists, publish });
  `, context);
  const parsed = JSON.parse(result);
  assert.match(parsed.materials, /Ткань для спецодежды/);
  assert.match(parsed.materials, /Оборудование/);
  assert.match(parsed.materials, /Материалы/);
  assert.match(parsed.materials, /Специалисты/);
  assert.match(parsed.materials, /catalog-deal-tabs/);
  assert.match(parsed.materials, /href="#\/catalog\/materials\/purchase"/);
  assert.doesNotMatch(parsed.equipment, /Ткань для спецодежды/);
  assert.match(parsed.equipment, /Токарный станок 16К20/);
  assert.doesNotMatch(parsed.equipment, /Экскаватор CAT 320/);
  assert.match(parsed.locations, /value="Ярославль" selected/);
  assert.match(parsed.instructions, /Инструкции/);
  assert.match(parsed.instructions, /Как подготовить оборудование к аренде/);
  assert.match(parsed.documents, /Документы и шаблоны/);
  assert.match(parsed.documents, /Договор купли-продажи/);
  assert.match(parsed.specialists, /data-form="specialists-filters"/);
  assert.match(parsed.specialists, /Специальность/);
  assert.doesNotMatch(parsed.specialists, /catalog-deal-tabs/);
  assert.doesNotMatch(parsed.materials, /href="#\/catalog\/materials\/rent"/);
  assert.match(parsed.equipment, /href="#\/catalog\/equipment\/rent"/);
  assert.match(parsed.publish, /value="Материалы"/);
  assert.match(parsed.publish, /data-publish-material/);
  assert.match(parsed.publish, /name="location"/);
  assert.match(parsed.publish, /value="purchase"/);
  assert.match(parsed.publish, /data-publish-rent/);
});

test('frontend material payload excludes equipment instructions and documents', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    const values = { category: 'Материалы', type: 'sale', title: 'Ткань', description: 'Ткань для спецодежды', condition: 'Новое', price: '18500', location: 'Рыбинск', materialType: 'Ткань', composition: '100% хлопок', size: 'Ширина 150 см', instruction: 'on', docs: 'on', manufacturer: 'CAT' };
    const material = listingPayloadFromForm({ get(key) { return values[key] || ''; } });
    const equipment = listingPayloadFromForm({ get(key) { return key === 'category' ? 'Строительная техника' : values[key] || ''; } });
    JSON.stringify({ material, equipment });
  `, context);
  const parsed = JSON.parse(result);
  assert.equal(parsed.material.category, 'Материалы');
  assert.equal(parsed.material.specs.materialType, 'Ткань');
  assert.equal(parsed.material.specs.manufacturer, undefined);
  assert.equal(parsed.material.instruction, false);
  assert.equal(parsed.material.docs, false);
  assert.equal(parsed.equipment.specs.manufacturer, 'CAT');
  assert.equal(parsed.equipment.instruction, true);
  assert.equal(parsed.equipment.docs, true);
});

test('frontend global add button is visible to guests and preserves login restrictions', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB();
    session = null;
    const guest = header();
    session = { userId: 'u_company' };
    const company = header();
    session = { userId: 'u_admin' };
    const admin = header();
    JSON.stringify({ guest, company, admin });
  `, context);
  const parsed = JSON.parse(result);
  for (const navigation of [parsed.guest, parsed.company, parsed.admin]) {
    assert.match(navigation, /\+ Добавить объявление/);
    assert.match(navigation, /header-add-listing/);
    assert.doesNotMatch(navigation, /Специалисты/);
  }
  assert.match(parsed.guest, /header-add-listing" href="#\/auth"/);
  assert.match(parsed.company, /header-add-listing" href="#\/publish"/);
  assert.match(parsed.admin, /href="#\/admin"/);
});


test('frontend purchase requests use a separate type and seller response', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB();
    const values = { category: 'Строительная техника', type: 'purchase', title: 'Нужен погрузчик', description: 'Ищем погрузчик', condition: 'Б/у', price: '200000', deposit: '50000', rentPeriod: 'мес.', location: 'Рыбинск' };
    const payload = listingPayloadFromForm({ get(key) { return values[key] || ''; } });
    db.listings.push({ id: 'purchase_demo', ownerId: 'u_company', type: 'purchase', category: 'Строительная техника', title: 'Нужен погрузчик', status: 'active' });
    session = { userId: 'u_company2' };
    startDeal('purchase_demo');
    const deal = db.deals[db.deals.length - 1];
    ui.filters = { ...defaultFilters(), section: 'equipment', type: 'purchase' };
    const catalog = catalogPage(['catalog', 'equipment', 'purchase']);
    JSON.stringify({ payload, deal, catalog });
  `, context);
  const parsed = JSON.parse(result);
  assert.equal(parsed.payload.type, 'purchase');
  assert.equal(parsed.payload.rentPeriod, '');
  assert.equal(parsed.payload.deposit, 0);
  assert.equal(parsed.deal.sellerId, 'u_company2');
  assert.equal(parsed.deal.buyerId, 'u_company');
  assert.equal(parsed.deal.type, 'sale');
  assert.equal(parsed.deal.rental, null);
  assert.match(parsed.catalog, /Заявки на покупку/);
  assert.match(parsed.catalog, /catalog-deal-tabs/);
  assert.match(parsed.catalog, /Покупка/);
});

test('frontend cart keeps catalog listings and excludes purchase requests', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB(); cart = []; session = null;
    db.listings.push({ id: 'purchase_cart', ownerId: 'u_company', type: 'purchase', category: 'Строительная техника', title: 'Заявка не для корзины', status: 'active', price: 100, location: 'Рыбинск' });
    toggleCart('l2'); toggleCart('l1'); toggleCart('purchase_cart');
    const beforeRemoval = cartCount();
    const page = cartPage();
    const navigation = header();
    removeFromCart('l2');
    JSON.stringify({ beforeRemoval, afterRemoval: cartCount(), page, navigation, cart });
  `, context);
  const parsed = JSON.parse(result);
  assert.equal(parsed.beforeRemoval, 2);
  assert.equal(parsed.afterRemoval, 1);
  assert.match(parsed.page, /Токарный станок 16К20/);
  assert.match(parsed.page, /Экскаватор CAT 320/);
  assert.doesNotMatch(parsed.page, /Заявка не для корзины/);
  assert.match(parsed.page, /data-action="remove-cart"/);
  assert.match(parsed.navigation, /href="#\/cart"/);
  assert.deepEqual(parsed.cart, ['l1']);
});

test('frontend commerce prototype keeps packages and marks promotion as demo', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB(); cart = []; session = { userId: 'u_company' };
    db.listings[0].promotion = 'demo';
    const card = listingCard(db.listings[0]);
    const detail = listingPage('l1');
    const publish = publishPage();
    const packages = packagesPage();
    const dashboard = dashboardPackages(currentUser());
    JSON.stringify({ card, detail, publish, packages, dashboard });
  `, context);
  const parsed = JSON.parse(result);
  assert.match(parsed.card, /Продвижение • демо/);
  assert.match(parsed.detail, /Продвижение • демо/);
  assert.match(parsed.publish, /name="promotion"/);
  assert.match(parsed.publish, /не влияет на сортировку/);
  assert.match(parsed.packages, /Подписка и пакеты/);
  assert.match(parsed.packages, /Базовый/);
  assert.match(parsed.packages, /Премиум/);
  assert.match(parsed.dashboard, /Текущая подписка/);
});

test('frontend materials hide rent and specialists show filters without deal tabs', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB();
    db.listings.push({ id: 'material_rent', ownerId: 'u_company', type: 'rent', category: 'Материалы', title: 'Аренда материала', description: 'Старый маршрут', condition: 'Новое', price: 100, location: 'Рыбинск', status: 'active', createdAt: today() });
    ui.filters = { ...defaultFilters(), section: 'materials', type: 'rent' };
    const rentRoute = catalogPage(['catalog', 'materials', 'rent']);
    const saleRoute = catalogPage(['catalog', 'materials', 'sale']);
    cart = ['material_rent'];
    const materialRentAllowed = canAddToCart(getListing('material_rent'));
    const materialRentCart = cartPage();
    ui.specialistFilters = { q: 'электрик', specialty: 'Электрик', location: 'Рыбинск' };
    const specialists = specialistsPage();
    JSON.stringify({ rentRoute, saleRoute, specialists, specialistTabs: catalogDealTabs('specialists', 'sale'), filters: ui.specialistFilters, materialRentAllowed, materialRentCart });
  `, context);
  const parsed = JSON.parse(result);
  assert.doesNotMatch(parsed.rentRoute, /Аренда материала/);
  assert.doesNotMatch(parsed.rentRoute, /href="#\/catalog\/materials\/rent"/);
  assert.match(parsed.rentRoute, /href="#\/catalog\/materials\/sale"/);
  assert.match(parsed.saleRoute, /catalog-deal-tabs/);
  assert.match(parsed.specialists, /data-form="specialists-filters"/);
  assert.match(parsed.specialists, /value="электрик"/);
  assert.match(parsed.specialists, /value="Рыбинск" selected/);
  assert.doesNotMatch(parsed.specialists, /catalog-deal-tabs/);
  assert.equal(parsed.specialistTabs, '');
  assert.equal(parsed.materialRentAllowed, false);
  assert.match(parsed.materialRentCart, /Недоступно/);
  assert.deepEqual(parsed.filters, { q: 'электрик', specialty: 'Электрик', location: 'Рыбинск' });
});

test('frontend demo catalog includes companies, materials and purchase requests', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB();
    JSON.stringify({
      companies: db.users.filter(user => ['u_company4', 'u_company5'].includes(user.id)).map(user => user.display),
      individual: db.users.some(user => user.id === 'u_individual2'),
      materials: db.listings.filter(listing => listing.category === 'Материалы' && listing.type === 'sale').map(listing => listing.title),
      purchases: db.listings.filter(listing => listing.type === 'purchase').map(listing => listing.title),
      materialRent: db.listings.filter(listing => listing.category === 'Материалы' && listing.type === 'rent').length,
    });
  `, context);
  const parsed = JSON.parse(result);
  assert.deepEqual(parsed.companies, ['СтройМаркет', 'МеталлСнаб']);
  assert.equal(parsed.individual, true);
  assert.ok(parsed.materials.includes('Ткань для спецодежды'));
  assert.ok(parsed.materials.includes('Металлический лист 2 мм'));
  assert.ok(parsed.purchases.includes('Нужен погрузчик для склада'));
  assert.ok(parsed.purchases.includes('Нужна ткань для спецодежды'));
  assert.equal(parsed.materialRent, 0);
});

test('frontend cart checkout creates demo deals without payment', () => {
  const context = loadFrontend();
  const result = vm.runInContext(`
    db = defaultDB(); cart = ['l2', 'l1']; session = { userId: 'u_company3' };
    const before = db.deals.length;
    checkoutCart();
    const created = db.deals.slice(before);
    JSON.stringify({ before, after: db.deals.length, created, cart, hash: location.hash });
  `, context);
  const parsed = JSON.parse(result);
  assert.equal(parsed.after, parsed.before + 2);
  assert.equal(parsed.created.length, 2);
  assert.deepEqual(parsed.cart, []);
  assert.equal(parsed.created[0].sellerId, 'u_company2');
  assert.equal(parsed.created[0].buyerId, 'u_company3');
  assert.equal(parsed.created[0].rental, null);
  assert.equal(parsed.created[1].sellerId, 'u_company');
  assert.equal(parsed.created[1].buyerId, 'u_company3');
  assert.ok(parsed.created[1].rental);
  assert.match(parsed.created[0].messages[0].text, /Оплата не проводилась/);
  assert.equal(parsed.hash, '#/dashboard/deals');
});
