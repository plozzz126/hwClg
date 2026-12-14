'use strict';
const config = require('./config');
const { openDatabase } = require('./db/connection');
const { migrate } = require('./db/migrate');
const { createFileStorage } = require('./services/fileStorage');
const { createContainer } = require('./container');
const { createApp } = require('./app');
const { createScheduler } = require('./jobs/scheduler');

const db = openDatabase(config.dbPath);
migrate(db, { log: console.log });

const container = createContainer({ config, db, fileStorage: createFileStorage(config.uploadDir) });
const app = createApp(container);

const scheduler = createScheduler({ jobs: container.jobs });

const server = app.listen(config.port, () => {
  console.log(`StayNest запущен: ${config.baseUrl} (порт ${config.port}, ${config.env})`);
  scheduler.start();
});

// Корректное завершение: systemd/pm2 присылают SIGTERM при перезапуске
function shutdown(signal) {
  console.log(`Получен ${signal}, завершаем работу`);
  scheduler.stop();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
