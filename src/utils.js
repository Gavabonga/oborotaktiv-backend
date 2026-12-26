const crypto = require('crypto');
const { query } = require('./db');

const asyncHandler = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const uid = prefix => `${prefix}_${crypto.randomUUID()}`;
const dateOffset = days => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};
const now = () => new Date().toISOString();

async function insert(table, row) {
  const keys = Object.keys(row);
  const values = keys.map(key => row[key]);
  const placeholders = keys.map((_, index) => `$${index + 1}`);
  await query(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders.join(', ')})`, values);
  return row;
}

function canAccessDeal(user, deal) {
  return Boolean(user && deal && (user.role === 'admin' || deal.seller_id === user.id || deal.buyer_id === user.id));
}

module.exports = { asyncHandler, uid, dateOffset, now, insert, canAccessDeal };
