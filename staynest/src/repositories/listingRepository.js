'use strict';
const crypto = require('node:crypto');

const LISTING_FIELDS = [
  'title', 'description', 'city', 'address', 'price_per_night',
  'max_guests', 'house_rules', 'deposit_amount',
];

function createListingRepository(db) {
  const coverSql = '(SELECT file_name FROM listing_photos p WHERE p.listing_id = l.id ORDER BY position, id LIMIT 1)';

  return {
    create(hostId, data) {
      const info = db.prepare(`
        INSERT INTO listings (host_id, ics_token, ${LISTING_FIELDS.join(', ')})
        VALUES (?, ?, ${LISTING_FIELDS.map(() => '?').join(', ')})
      `).run(hostId, crypto.randomBytes(16).toString('hex'), ...LISTING_FIELDS.map((f) => data[f]));
      return Number(info.lastInsertRowid);
    },

    update(id, data) {
      db.prepare(`
        UPDATE listings SET ${LISTING_FIELDS.map((f) => `${f} = ?`).join(', ')},
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `).run(...LISTING_FIELDS.map((f) => data[f]), id);
    },

    setIcsToken(id, token) {
      db.prepare('UPDATE listings SET ics_token = ? WHERE id = ?').run(token, id);
    },

    delete(id) {
      db.prepare('DELETE FROM listings WHERE id = ?').run(id);
    },

    findById(id) {
      return db.prepare(`
        SELECT l.*, u.name AS host_name, ${coverSql} AS cover
        FROM listings l JOIN users u ON u.id = l.host_id
        WHERE l.id = ?
      `).get(id) || null;
    },

    listPhotos(listingId) {
      return db.prepare('SELECT * FROM listing_photos WHERE listing_id = ? ORDER BY position, id').all(listingId);
    },

    addPhotos(listingId, fileNames) {
      const start = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 FROM listing_photos WHERE listing_id = ?')
        .pluck().get(listingId);
      const insert = db.prepare('INSERT INTO listing_photos (listing_id, file_name, position) VALUES (?, ?, ?)');
      fileNames.forEach((name, i) => insert.run(listingId, name, start + i));
    },

    deletePhotos(listingId, photoIds) {
      if (photoIds.length === 0) return [];
      const marks = photoIds.map(() => '?').join(', ');
      const rows = db.prepare(`SELECT file_name FROM listing_photos WHERE listing_id = ? AND id IN (${marks})`)
        .pluck().all(listingId, ...photoIds);
      db.prepare(`DELETE FROM listing_photos WHERE listing_id = ? AND id IN (${marks})`).run(listingId, ...photoIds);
      return rows;
    },

    listRooms(listingId) {
      return db.prepare('SELECT * FROM listing_rooms WHERE listing_id = ? ORDER BY position, id').all(listingId);
    },

    replaceRooms(listingId, names) {
      db.prepare('DELETE FROM listing_rooms WHERE listing_id = ?').run(listingId);
      const insert = db.prepare('INSERT INTO listing_rooms (listing_id, name, position) VALUES (?, ?, ?)');
      names.forEach((name, i) => insert.run(listingId, name, i));
    },

    /**
     * Поиск с фильтрами. busyFilter — необязательный SQL-фрагмент от сервиса
     * доступности, исключающий квартиры, занятые на выбранные даты.
     */
    search({ city, priceMin, priceMax, guests, hostId, busyFilter, limit, offset }) {
      const where = [];
      const params = {};
      if (city) { where.push('ulower(l.city) LIKE @city'); params.city = `%${city.toLowerCase()}%`; }
      if (priceMin) { where.push('l.price_per_night >= @priceMin'); params.priceMin = priceMin; }
      if (priceMax) { where.push('l.price_per_night <= @priceMax'); params.priceMax = priceMax; }
      if (guests) { where.push('l.max_guests >= @guests'); params.guests = guests; }
      if (hostId) { where.push('l.host_id = @hostId'); params.hostId = hostId; }
      if (busyFilter) { where.push(busyFilter.sql); Object.assign(params, busyFilter.params); }
      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

      const total = db.prepare(`SELECT COUNT(*) FROM listings l ${whereSql}`).pluck().get(params);
      const items = db.prepare(`
        SELECT l.*, u.name AS host_name, ${coverSql} AS cover
        FROM listings l JOIN users u ON u.id = l.host_id
        ${whereSql}
        ORDER BY l.created_at DESC, l.id DESC
        LIMIT @limit OFFSET @offset
      `).all({ ...params, limit, offset });
      return { items, total };
    },
  };
}

module.exports = { createListingRepository, LISTING_FIELDS };
