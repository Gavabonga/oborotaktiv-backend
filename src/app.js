const express = require('express');
const cors = require('cors');
const config = require('./config');
const { initDb, useMemory } = require('./db');

const app = express();
const ready = initDb();

app.use(cors({ origin: config.corsOrigin === '*' ? '*' : config.corsOrigin.split(',') }));
app.use(express.json({ limit: '8mb' }));

app.get('/api/health', (req, res) => res.json({ status: 'ok', database: useMemory ? 'memory-postgresql' : 'postgresql' }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/listings', require('./routes/listings'));
app.use('/api/users', require('./routes/users'));
app.use('/api/deals', require('./routes/deals'));
app.use('/api/rentals', require('./routes/rentals'));
app.use('/api', require('./routes/partners'));
app.use('/api', require('./routes/packages'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/support', require('./routes/support'));

app.use((req, res) => res.status(404).json({ error: 'API route not found' }));
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

module.exports = { app, ready };
