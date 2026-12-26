const config = require('./config');
const { app, ready } = require('./app');
const { closeDb, useMemory } = require('./db');

ready.then(() => {
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`ОборотАКТИВ API listening on 0.0.0.0:${config.port}`);
    console.log(`Database: ${useMemory ? 'in-memory PostgreSQL (demo)' : 'PostgreSQL'}`);
    if (useMemory) console.log('Для постоянного хранилища задайте DATABASE_URL');
  });
  const shutdown = async () => {
    server.close(async () => { await closeDb(); process.exit(0); });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}).catch(error => {
  console.error('Failed to initialize backend:', error);
  process.exit(1);
});
