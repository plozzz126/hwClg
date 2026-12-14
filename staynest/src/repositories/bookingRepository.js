'use strict';

// Столбцы, которые сервис может менять через update()
const UPDATABLE = new Set([
  'status', 'hold_expires_at', 'deposit_status', 'deposit_withheld',
  'deposit_refund_at', 'review_deadline', 'updated_at',
]);

// Бронь занимает даты, если она не отменена и не является просроченным удержанием
const OCCUPYING_SQL = `b.status != 'cancelled' AND NOT (b.status = 'pending' AND b.hold_expires_at <= @now)`;

function createBookingRepository(db) {
  const SELECT_FULL = `
    SELECT b.*, l.title AS listing_title, l.city AS listing_city, l.address AS listing_address,
           l.host_id, h.name AS host_name, g.name AS guest_name,
           (SELECT file_name FROM listing_photos p WHERE p.listing_id = l.id ORDER BY position, id LIMIT 1) AS cover
    FROM bookings b
    JOIN listings l ON l.id = b.listing_id
    JOIN users h ON h.id = l.host_id
    JOIN users g ON g.id = b.guest_id`;

  return {
    OCCUPYING_SQL,

    create(data) {
      const info = db.prepare(`
        INSERT INTO bookings (listing_id, guest_id, start_date, end_date, guests_count, nights,
          total_price, deposit_amount, status, hold_expires_at, created_at, updated_at)
        VALUES (@listing_id, @guest_id, @start_date, @end_date, @guests_count, @nights,
          @total_price, @deposit_amount, @status, @hold_expires_at, @created_at, @created_at)
      `).run(data);
      return Number(info.lastInsertRowid);
    },

    findById(id) {
      return db.prepare(`${SELECT_FULL} WHERE b.id = ?`).get(id) || null;
    },

    update(id, fields) {
      const keys = Object.keys(fields);
      for (const k of keys) if (!UPDATABLE.has(k)) throw new Error(`Поле ${k} нельзя менять`);
      db.prepare(`UPDATE bookings SET ${keys.map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`)
        .run({ ...fields, id });
    },

    listForGuest(guestId) {
      return db.prepare(`${SELECT_FULL} WHERE b.guest_id = ? ORDER BY b.start_date DESC, b.id DESC`).all(guestId);
    },

    listForHost(hostId) {
      return db.prepare(`${SELECT_FULL} WHERE l.host_id = ? ORDER BY b.start_date DESC, b.id DESC`).all(hostId);
    },

    listByStatus(status) {
      return db.prepare(`${SELECT_FULL} WHERE b.status = ? ORDER BY b.updated_at`).all(status);
    },

    /** Брони квартиры, занимающие хотя бы одну ночь из [start, end). */
    findOverlapping(listingId, start, end, nowIso, excludeId = 0) {
      return db.prepare(`
        SELECT b.id, b.start_date, b.end_date, b.status, b.hold_expires_at FROM bookings b
        WHERE b.listing_id = @listingId AND b.id != @excludeId AND ${OCCUPYING_SQL}
          AND b.start_date < @end AND @start < b.end_date
      `).all({ listingId, start, end, now: nowIso, excludeId });
    },

    /** Занимающие даты брони квартиры в окне [from, to) — для календаря. */
    listOccupyingInRange(listingId, from, to, nowIso) {
      return db.prepare(`
        SELECT b.id, b.start_date, b.end_date, b.status, b.hold_expires_at FROM bookings b
        WHERE b.listing_id = @listingId AND ${OCCUPYING_SQL}
          AND b.start_date < @to AND @from < b.end_date
        ORDER BY b.start_date
      `).all({ listingId, from, to, now: nowIso });
    },

    hasOpen(listingId) {
      return Boolean(db.prepare(`SELECT 1 FROM bookings WHERE listing_id = ?
        AND status NOT IN ('completed', 'cancelled') LIMIT 1`).get(listingId));
    },

    findExpiredHolds(nowIso) {
      return db.prepare(`SELECT id FROM bookings WHERE status = 'pending' AND hold_expires_at <= ?`).pluck().all(nowIso);
    },

    findDueDepositRefunds(nowIso) {
      return db.prepare(`SELECT id FROM bookings WHERE status = 'checked_out' AND deposit_refund_at <= ?`).pluck().all(nowIso);
    },

    addEvent(e) {
      db.prepare(`
        INSERT INTO booking_events (booking_id, type, from_status, to_status, actor_id, actor_role, message, created_at)
        VALUES (@bookingId, @type, @fromStatus, @toStatus, @actorId, @actorRole, @message, @createdAt)
      `).run({ fromStatus: null, toStatus: null, actorId: null, ...e });
    },

    listEvents(bookingId) {
      return db.prepare(`
        SELECT e.*, u.name AS actor_name FROM booking_events e
        LEFT JOIN users u ON u.id = e.actor_id
        WHERE e.booking_id = ? ORDER BY e.id
      `).all(bookingId);
    },
  };
}

module.exports = { createBookingRepository, OCCUPYING_SQL };
