'use strict';
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

function openDatabase(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  // Встроенные LOWER/NOCASE в SQLite работают только с латиницей
  db.function('ulower', { deterministic: true }, (v) => (v == null ? null : String(v).toLowerCase()));
  return db;
}

module.exports = { openDatabase };
