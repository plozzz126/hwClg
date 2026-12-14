'use strict';

function createDisputeRepository(db) {
  return {
    create({ bookingId, openedBy, reason, claimAmount, photoIds = [], createdAt }) {
      db.prepare(`INSERT INTO disputes (booking_id, opened_by, reason, claim_amount, photo_ids, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`).run(bookingId, openedBy, reason, claimAmount, JSON.stringify(photoIds), createdAt);
    },
    findById(id) {
      return db.prepare('SELECT * FROM disputes WHERE id = ?').get(id) || null;
    },
    findByBooking(bookingId) {
      return db.prepare(`SELECT d.*, u.name AS opened_by_name, m.name AS resolved_by_name FROM disputes d
        JOIN users u ON u.id = d.opened_by LEFT JOIN users m ON m.id = d.resolved_by
        WHERE d.booking_id = ?`).get(bookingId) || null;
    },
    resolve(bookingId, { resolution, withheldAmount, resolvedBy, resolvedAt }) {
      db.prepare(`UPDATE disputes SET status = 'resolved', resolution = ?, withheld_amount = ?,
        resolved_by = ?, resolved_at = ? WHERE booking_id = ?`)
        .run(resolution, withheldAmount, resolvedBy, resolvedAt, bookingId);
    },
    listOpen() {
      return db.prepare(`SELECT d.*, b.deposit_amount, l.title AS listing_title, g.name AS guest_name, h.name AS host_name
        FROM disputes d JOIN bookings b ON b.id = d.booking_id JOIN listings l ON l.id = b.listing_id
        JOIN users g ON g.id = b.guest_id JOIN users h ON h.id = l.host_id
        WHERE d.status = 'open' ORDER BY d.created_at`).all();
    },
  };
}

module.exports = { createDisputeRepository };
