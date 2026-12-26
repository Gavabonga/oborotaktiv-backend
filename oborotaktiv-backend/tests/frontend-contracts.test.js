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
