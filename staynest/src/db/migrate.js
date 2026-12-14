'use strict';
// Простой раннер миграций: применяет по порядку файлы migrations/NNN_*.sql,
// которых ещё нет в таблице schema_migrations. Каждая миграция — в транзакции.
const fs = require('node:fs');
const path = require('node:path');

const MIGRATIONS_DIR = path.join(__dirname, '..', '..', 'migrations');

function migrate(db, { log = () => {} } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  const applied = new Set(db.prepare('SELECT name FROM schema_migrations').pluck().all());
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(file);
    })();
    log(`Применена миграция ${file}`);
  }
}

module.exports = { migrate };

if (require.main === module) {
  const config = require('../config');
  const { openDatabase } = require('./connection');
  const db = openDatabase(config.dbPath);
  migrate(db, { log: console.log });
  console.log('Миграции применены');
}
