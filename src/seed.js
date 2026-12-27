const bcrypt = require('bcryptjs');

const dateOffset = days => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

async function insert(pool, table, row) {
  const keys = Object.keys(row);
  const values = keys.map(key => row[key]);
  const placeholders = keys.map((_, index) => `$${index + 1}`);
  await pool.query(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders.join(', ')})`, values);
}

async function seedTariffs(pool) {
  const tariffs = [
    { package_key: 'basic', name: 'Базовый', price_monthly: null, price_yearly: null, listings_limit: 5 },
    { package_key: 'premium', name: 'Премиум', price_monthly: null, price_yearly: null, listings_limit: 50 },
  ];
  const existing = await pool.query('SELECT package_key FROM tariffs');
  const existingKeys = new Set(existing.rows.map(row => row.package_key));
  for (const tariff of tariffs) {
    if (!existingKeys.has(tariff.package_key)) await insert(pool, 'tariffs', tariff);
  }
}

async function seed(pool, { includeDemo = true } = {}) {
  await seedTariffs(pool);
  if (!includeDemo) return;

  const existingUsers = await pool.query('SELECT id FROM users');
  const existingUserIds = new Set(existingUsers.rows.map(row => row.id));
  const isEmptyDemo = existingUserIds.size === 0;

  const passwordHash = bcrypt.hashSync('demo1234', 10);
  const users = [
    { id: 'u_company', role: 'company', name: 'Строительная компания', legal_name: 'ООО «СтройРесурс»', display_name: 'Строительная компания', company_type: 'Строительная', region: 'Рыбинск', public_id: 1042, verified: 1, rating: 4.8, deals_count: 12, email: 'company@demo.ru', phone: '+7 (900) 000-10-42', inn: '7612000001', password_hash: passwordHash, package_key: 'premium', package_status: 'active', package_expires: dateOffset(50), created_at: dateOffset(-30) },
    { id: 'u_company2', role: 'company', name: 'Производственная компания', legal_name: 'ООО «МеталлПром»', display_name: 'Производственная компания', company_type: 'Производственная', region: 'Рыбинск', public_id: 2087, verified: 1, rating: 5, deals_count: 8, email: 'metal@demo.ru', phone: '+7 (900) 000-20-87', inn: '7612000002', password_hash: passwordHash, package_key: 'basic', package_status: 'active', package_expires: dateOffset(20), created_at: dateOffset(-25) },
    { id: 'u_company3', role: 'company', name: 'Торговая компания', legal_name: 'ИП Соколов А. В.', display_name: 'Торговая компания', company_type: 'Торговая', region: 'Рыбинск', public_id: 3310, verified: 1, rating: 4.6, deals_count: 3, email: 'trade@demo.ru', phone: '+7 (900) 000-33-10', inn: '7612000003', password_hash: passwordHash, package_key: 'basic', package_status: 'active', package_expires: dateOffset(12), created_at: dateOffset(-20) },
    { id: 'u_buyer', role: 'company', name: 'Торговая компания', legal_name: 'ООО «ТехноТорг»', display_name: 'Торговая компания', company_type: 'Торговая', region: 'Рыбинск', public_id: 4120, verified: 1, rating: 4.9, deals_count: 5, email: 'buyer@demo.ru', phone: '+7 (900) 000-41-20', inn: '7612000004', password_hash: passwordHash, package_key: 'basic', package_status: 'active', package_expires: dateOffset(25), created_at: dateOffset(-18) },
    { id: 'u_individual', role: 'individual', name: 'Иван Петров', legal_name: 'Иван Петров', display_name: 'Иван Петров', company_type: null, region: 'Рыбинск', public_id: 5501, verified: 1, rating: 5, deals_count: 2, email: 'individual@demo.ru', phone: '+7 (900) 000-55-01', inn: null, password_hash: passwordHash, package_key: null, package_status: 'none', package_expires: null, created_at: dateOffset(-15) },
    { id: 'u_admin', role: 'admin', name: 'Администратор', legal_name: 'Администратор', display_name: 'Администратор', company_type: null, region: 'Рыбинск', public_id: 1, verified: 1, rating: 0, deals_count: 0, email: 'admin@demo.ru', phone: null, inn: null, password_hash: passwordHash, package_key: null, package_status: 'none', package_expires: null, created_at: dateOffset(-40) },
    { id: 'u_partner', role: 'partner', name: 'Рыбинск Логистика', legal_name: 'ООО «Рыбинск Логистика»', display_name: 'Рыбинск Логистика', company_type: null, region: 'Рыбинск', public_id: 7001, verified: 1, rating: 0, deals_count: 0, email: 'partner@demo.ru', phone: null, inn: null, password_hash: passwordHash, package_key: null, package_status: 'none', package_expires: null, created_at: dateOffset(-35) },
    { id: 'u_newco', role: 'company', name: 'Сервисная компания', legal_name: 'ООО «Новые Технологии»', display_name: 'Сервисная компания', company_type: 'Сервисная', region: 'Рыбинск', public_id: 8301, verified: 0, rating: 0, deals_count: 0, email: 'newco@demo.ru', phone: null, inn: '7612000008', password_hash: passwordHash, package_key: null, package_status: 'none', package_expires: null, created_at: dateOffset(-2) },
    { id: 'u_company4', role: 'company', name: 'СтройМаркет', legal_name: 'ООО «СтройМаркет»', display_name: 'СтройМаркет', company_type: 'Строительная', region: 'Рыбинск', public_id: 8402, verified: 1, rating: 4.7, deals_count: 4, email: 'stroy@demo.ru', phone: '+7 (900) 000-84-02', inn: '7612000042', password_hash: passwordHash, package_key: 'basic', package_status: 'active', package_expires: dateOffset(28), created_at: dateOffset(-16) },
    { id: 'u_company5', role: 'company', name: 'МеталлСнаб', legal_name: 'ООО «МеталлСнаб»', display_name: 'МеталлСнаб', company_type: 'Производственная', region: 'Ярославль', public_id: 8503, verified: 1, rating: 4.9, deals_count: 7, email: 'metall@demo.ru', phone: '+7 (900) 000-85-03', inn: '7612000043', password_hash: passwordHash, package_key: 'premium', package_status: 'active', package_expires: dateOffset(45), created_at: dateOffset(-14) },
    { id: 'u_individual2', role: 'individual', name: 'Мария Соколова', legal_name: 'Мария Соколова', display_name: 'Мария Соколова', company_type: null, region: 'Углич', public_id: 5602, verified: 1, rating: 4.8, deals_count: 1, email: 'maria@demo.ru', phone: '+7 (900) 000-56-02', inn: null, password_hash: passwordHash, package_key: null, package_status: 'none', package_expires: null, created_at: dateOffset(-12) },
  ];
  for (const user of users) {
    user.email_verified = 1;
    if (!existingUserIds.has(user.id)) await insert(pool, 'users', user);
  }

  const listings = [
    { id: 'l1', owner_id: 'u_company', type: 'rent', category: 'Строительная техника', subcategory: 'Экскаваторы', title: 'Экскаватор CAT 320', description: 'Работоспособный экскаватор после планового обслуживания. Готов к аренде, есть документация и инструктаж.', condition: 'Б/у', specs: JSON.stringify({ manufacturer: 'CAT', year: '2018', power: '150 л.с.', weight: '20 т', dimensions: '8000 × 2500 × 3000 мм' }), price: 45000, rent_period: 'мес.', deposit: 50000, location: 'Рыбинск', delivery: 1, photo_count: 6, video: 0, instruction: 1, docs: 1, status: 'active', created_at: dateOffset(-4) },
    { id: 'l2', owner_id: 'u_company2', type: 'sale', category: 'Металлообрабатывающие станки', subcategory: 'Токарные станки', title: 'Токарный станок 16К20', description: 'Токарный станок в рабочем состоянии. Подходит для серийной и единичной обработки металла.', condition: 'Б/у', specs: JSON.stringify({ manufacturer: 'Станкостроительный завод', year: '2015', power: '7,5 кВт', dimensions: '2200 × 1100 × 1500 мм', cnc: 'Нет' }), price: 380000, rent_period: null, deposit: null, location: 'Ярославль', delivery: 1, photo_count: 4, video: 0, instruction: 0, docs: 1, status: 'active', created_at: dateOffset(-7) },
    { id: 'l3', owner_id: 'u_company3', type: 'sale', category: 'Энергетическое оборудование', subcategory: 'Генераторы', title: 'Дизельный генератор 100 кВт', description: 'Новый генератор с гарантией и паспортом. Можно организовать доставку через партнёра платформы.', condition: 'Новое', specs: JSON.stringify({ manufacturer: 'FG Wilson', year: '2020', power: '100 кВт', voltage: '400 В', fuel: 'Дизель' }), price: 620000, rent_period: null, deposit: null, location: 'Углич', delivery: 1, photo_count: 5, video: 1, instruction: 1, docs: 1, status: 'active', created_at: dateOffset(-2) },
    { id: 'l4', owner_id: 'u_company', type: 'rent', category: 'Энергетическое оборудование', subcategory: 'Компрессоры', title: 'Винтовой компрессор 11 кВт', description: 'Компрессор для производственных задач. Аренда по дням, возможен инструктаж перед запуском.', condition: 'Б/у', specs: JSON.stringify({ manufacturer: 'Atlas Copco', year: '2019', power: '11 кВт', pressure: '8 бар' }), price: 12000, rent_period: 'день', deposit: 20000, location: 'Рыбинск', delivery: 0, photo_count: 3, video: 0, instruction: 1, docs: 0, status: 'active', created_at: dateOffset(-10) },
    { id: 'l5', owner_id: 'u_company2', type: 'sale', category: 'Складское / Логистическое', subcategory: 'Погрузчики', title: 'Вилочный погрузчик Toyota 8FD', description: 'Погрузчик после диагностики. На модерации перед публикацией в каталоге.', condition: 'После ремонта', specs: JSON.stringify({ manufacturer: 'Toyota', year: '2017', power: '80 л.с.', weight: '4,5 т' }), price: 450000, rent_period: null, deposit: null, location: 'Рыбинск', delivery: 1, photo_count: 4, video: 0, instruction: 0, docs: 1, status: 'pending', created_at: dateOffset(0) },
    { id: 'l6', owner_id: 'u_company', type: 'rent', category: 'Деревообрабатывающее', subcategory: 'Пилорамы', title: 'Ленточная пилорама ЛП-80', description: 'Пилорама для аренды на срок от одного месяца. Есть чек-лист подготовки и инструктаж.', condition: 'Б/у', specs: JSON.stringify({ manufacturer: 'ЛП-80', year: '2021', power: '15 кВт', dimensions: '4200 × 1800 × 1600 мм' }), price: 28000, rent_period: 'мес.', deposit: 30000, location: 'Рыбинск', delivery: 1, photo_count: 4, video: 0, instruction: 1, docs: 1, status: 'active', created_at: dateOffset(-1) },
    { id: 'l7', owner_id: 'u_company3', type: 'sale', category: 'Сельскохозяйственное', subcategory: 'Тракторы', title: 'Трактор МТЗ-82.1', description: 'Трактор в хорошем состоянии, готов к продаже. Документы в порядке.', condition: 'Б/у', specs: JSON.stringify({ manufacturer: 'МТЗ', year: '2016', power: '81 л.с.', weight: '3,8 т' }), price: 550000, rent_period: null, deposit: null, location: 'Ростов', delivery: 1, photo_count: 5, video: 0, instruction: 0, docs: 1, status: 'active', created_at: dateOffset(-12) },
    { id: 'l8', owner_id: 'u_company4', type: 'sale', category: 'Строительная техника', subcategory: 'Бетономешалки', title: 'Бетономешалка BMS-130', description: 'Новая бетономешалка для небольших строительных работ, есть документация.', condition: 'Новое', specs: JSON.stringify({ manufacturer: 'BMS', year: '2024', power: '1,1 кВт', dimensions: '1200 × 700 × 1000 мм' }), price: 45000, rent_period: null, deposit: null, location: 'Рыбинск', delivery: 1, photo_count: 4, video: 0, instruction: 1, docs: 1, status: 'active', created_at: dateOffset(-3) },
    { id: 'l9', owner_id: 'u_company5', type: 'rent', category: 'Энергетическое оборудование', subcategory: 'Генераторы', title: 'Инверторный генератор 5 кВт', description: 'Генератор для выездных работ, аренда по дням с инструктажем.', condition: 'Б/у', specs: JSON.stringify({ manufacturer: 'Honda', year: '2022', power: '5 кВт' }), price: 2500, rent_period: 'день', deposit: 5000, location: 'Ярославль', delivery: 0, photo_count: 3, video: 0, instruction: 1, docs: 1, status: 'active', created_at: dateOffset(-2) },
    { id: 'l10', owner_id: 'u_company4', type: 'sale', category: 'Материалы', subcategory: 'Текстиль', title: 'Ткань для спецодежды', description: 'Плотная ткань для пошива спецодежды, рулонами.', condition: 'Новое', specs: JSON.stringify({ materialType: 'Ткань', composition: '100% хлопок', size: 'Ширина 150 см, рулон 50 м' }), price: 18500, rent_period: null, deposit: null, location: 'Рыбинск', delivery: 1, photo_count: 3, video: 0, instruction: 0, docs: 0, status: 'active', created_at: dateOffset(-1) },
    { id: 'l11', owner_id: 'u_buyer', type: 'purchase', category: 'Складское / Логистическое', subcategory: 'Погрузчики', title: 'Нужен погрузчик для склада', description: 'Ищем погрузчик для склада с доставкой по Рыбинску.', condition: 'Б/у', specs: JSON.stringify({ manufacturer: 'Toyota', year: '2018' }), price: 300000, rent_period: null, deposit: null, location: 'Рыбинск', delivery: 0, photo_count: 2, video: 0, instruction: 0, docs: 0, status: 'active', created_at: dateOffset(-4) },
    { id: 'l12', owner_id: 'u_company5', type: 'sale', category: 'Материалы', subcategory: 'Металл', title: 'Металлический лист 2 мм', description: 'Лист стали для производства и строительства, нарезка по размеру.', condition: 'Новое', specs: JSON.stringify({ materialType: 'Сталь', composition: 'Сталь 09Г2С', size: '1500 × 6000 мм' }), price: 12000, rent_period: null, deposit: null, location: 'Углич', delivery: 1, photo_count: 4, video: 0, instruction: 0, docs: 0, status: 'active', created_at: dateOffset(-5) },
    { id: 'l13', owner_id: 'u_company4', type: 'rent', category: 'Строительная техника', subcategory: 'Леса', title: 'Леса строительные 4 яруса', description: 'Комплект лесов для фасадных работ, аренда на месяц.', condition: 'Б/у', specs: JSON.stringify({ manufacturer: 'СтройЛес', year: '2021', power: '4 яруса' }), price: 1500, rent_period: 'мес.', deposit: 3000, location: 'Ростов', delivery: 1, photo_count: 3, video: 0, instruction: 1, docs: 0, status: 'active', created_at: dateOffset(-6) },
    { id: 'l14', owner_id: 'u_company5', type: 'purchase', category: 'Материалы', subcategory: 'Текстиль', title: 'Нужна ткань для спецодежды', description: 'Ищем плотную ткань для пошива спецодежды, под размер заказа.', condition: 'Новое', specs: JSON.stringify({ materialType: 'Ткань', composition: 'Хлопок или смесь', size: 'Ширина от 140 см' }), price: 25000, rent_period: null, deposit: null, location: 'Ярославль', delivery: 0, photo_count: 2, video: 0, instruction: 0, docs: 0, status: 'active', created_at: dateOffset(-2) },
  ];
  const existingListings = await pool.query('SELECT id FROM listings');
  const existingListingIds = new Set(existingListings.rows.map(row => row.id));
  for (const listing of listings) if (!existingListingIds.has(listing.id)) await insert(pool, 'listings', listing);

  if (!isEmptyDemo) return;
  await insert(pool, 'deals', { id: 'd1', listing_id: 'l1', seller_id: 'u_company', buyer_id: 'u_buyer', type: 'rent', status: 'active', created_at: dateOffset(-20), rental_start: dateOffset(-20), rental_end: dateOffset(340), rental_amount: 45000, payment_day: Number(dateOffset(3).slice(-2)), payment_status: 'pending', next_payment: dateOffset(3) });
  await insert(pool, 'deals', { id: 'd2', listing_id: 'l2', seller_id: 'u_company2', buyer_id: 'u_individual', type: 'sale', status: 'contract', created_at: dateOffset(-8), rental_start: null, rental_end: null, rental_amount: null, payment_day: null, payment_status: null, next_payment: null });

  const messages = [
    { id: 'm1', deal_id: 'd1', from_user_id: null, text: 'Сделка создана после отклика на объявление.', created_at: `${dateOffset(-20)}T10:00:00` },
    { id: 'm2', deal_id: 'd1', from_user_id: 'u_company', text: 'Здравствуйте! Подтверждаю доступность оборудования на указанный период.', created_at: `${dateOffset(-20)}T11:20:00` },
    { id: 'm3', deal_id: 'd1', from_user_id: 'u_buyer', text: 'Добрый день! Подтверждаю условия. Подготовим документы.', created_at: `${dateOffset(-20)}T12:05:00` },
    { id: 'm4', deal_id: 'd2', from_user_id: null, text: 'Сделка создана после отклика на объявление.', created_at: `${dateOffset(-8)}T09:00:00` },
    { id: 'm5', deal_id: 'd2', from_user_id: 'u_company2', text: 'Договор подготовлен, можно загрузить подписанный скан.', created_at: `${dateOffset(-7)}T14:30:00` },
  ];
  for (const message of messages) await insert(pool, 'deal_messages', message);

  await insert(pool, 'partner_requests', { id: 'pr1', deal_id: 'd1', partner_id: 'u_partner', service: 'delivery', status: 'new', comment: 'Нужна доставка экскаватора по Рыбинску.', created_at: dateOffset(-1) });
  await insert(pool, 'partner_requests', { id: 'pr2', deal_id: 'd1', partner_id: 'u_partner', service: 'instruction', status: 'accepted', comment: 'Инструктаж перед началом аренды.', created_at: dateOffset(-2) });
  await insert(pool, 'payments', { id: 'pay_demo_1', user_id: 'u_company', package_key: 'premium', amount: null, status: 'demo', created_at: dateOffset(-20) });
  await insert(pool, 'payments', { id: 'pay_demo_2', user_id: 'u_company2', package_key: 'basic', amount: null, status: 'demo', created_at: dateOffset(-10) });
}

module.exports = { seed, seedTariffs };
