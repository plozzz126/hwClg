'use strict';
// Слой работы с БД: только SQL, никакой бизнес-логики.
function createUserRepository(db) {
  const PUBLIC_COLUMNS = 'id, email, name, role, created_at';
  return {
    create({ email, name, passwordHash, role }) {
      const info = db
        .prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)')
        .run(email, name, passwordHash, role);
      return Number(info.lastInsertRowid);
    },
    findById(id) {
      return db.prepare(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`).get(id) || null;
    },
    findByEmailWithHash(email) {
      return db.prepare('SELECT * FROM users WHERE email = ?').get(email) || null;
    },
    existsByEmail(email) {
      return Boolean(db.prepare('SELECT 1 FROM users WHERE email = ?').get(email));
    },
    list() {
      return db.prepare(`SELECT ${PUBLIC_COLUMNS} FROM users ORDER BY id`).all();
    },
  };
}

module.exports = { createUserRepository };
