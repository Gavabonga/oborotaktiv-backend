const path = require('path');
require('dotenv').config();

const isProduction = process.env.NODE_ENV === 'production';
const seedDemo = process.env.SEED_DEMO === undefined
  ? !isProduction
  : process.env.SEED_DEMO === 'true';

module.exports = {
  port: Number(process.env.PORT || 8001),
  jwtSecret: process.env.JWT_SECRET || 'local-development-secret-change-me',
  databaseUrl: process.env.DATABASE_URL || '',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  dataDirectory: path.join(__dirname, '..', 'data'),
  isProduction,
  seedDemo,
};
