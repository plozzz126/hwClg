'use strict';

function createActRepository(db) {
  return {
    create({ bookingId, type, authorId, comment, createdAt }) {
      return Number(db.prepare(`INSERT INTO booking_acts (booking_id, type, author_id, comment, created_at)
        VALUES (?, ?, ?, ?, ?)`).run(bookingId, type, authorId, comment, createdAt).lastInsertRowid);
    },
    addPhoto({ actId, roomName, fileName, note, takenAt }) {
      db.prepare('INSERT INTO act_photos (act_id, room_name, file_name, note, taken_at) VALUES (?, ?, ?, ?, ?)')
        .run(actId, roomName, fileName, note, takenAt);
    },
    findPhotosByIds(bookingId, type, ids) {
      if (ids.length === 0) return [];
      return db.prepare(`SELECT p.* FROM act_photos p JOIN booking_acts a ON a.id = p.act_id
        WHERE a.booking_id = ? AND a.type = ? AND p.id IN (${ids.map(() => '?').join(', ')})`).all(bookingId, type, ...ids);
    },
    exists(bookingId, type) {
      return Boolean(db.prepare('SELECT 1 FROM booking_acts WHERE booking_id = ? AND type = ?').get(bookingId, type));
    },
    /** Акты брони с фотографиями: { checkin: {...,photos}, checkout: {...,photos} } */
    findByBooking(bookingId) {
      const acts = db.prepare(`SELECT a.*, u.name AS author_name FROM booking_acts a
        JOIN users u ON u.id = a.author_id WHERE a.booking_id = ?`).all(bookingId);
      const photos = db.prepare('SELECT * FROM act_photos WHERE act_id = ? ORDER BY id');
      const result = {};
      for (const act of acts) result[act.type] = { ...act, photos: photos.all(act.id) };
      return result;
    },
  };
}

module.exports = { createActRepository };
