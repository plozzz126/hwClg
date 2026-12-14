'use strict';

function createReviewRepository(db) {
  return {
    create(r) {
      db.prepare(`INSERT INTO reviews (booking_id, author_id, target_user_id, author_role, rating, text, created_at)
        VALUES (@bookingId, @authorId, @targetUserId, @authorRole, @rating, @text, @createdAt)`).run(r);
    },
    listByBooking(bookingId) {
      return db.prepare(`SELECT r.*, u.name AS author_name FROM reviews r JOIN users u ON u.id = r.author_id
        WHERE r.booking_id = ? ORDER BY r.id`).all(bookingId);
    },
    countByBooking(bookingId) {
      return db.prepare('SELECT COUNT(*) FROM reviews WHERE booking_id = ?').pluck().get(bookingId);
    },
    exists(bookingId, authorId) {
      return Boolean(db.prepare('SELECT 1 FROM reviews WHERE booking_id = ? AND author_id = ?').get(bookingId, authorId));
    },
    publishForBooking(bookingId, nowIso) {
      return db.prepare('UPDATE reviews SET published_at = ? WHERE booking_id = ? AND published_at IS NULL')
        .run(nowIso, bookingId).changes;
    },
    /** Брони, у которых истёк срок отзывов, а неопубликованные отзывы остались. */
    findBookingsWithOverdueReviews(nowIso) {
      return db.prepare(`SELECT DISTINCT r.booking_id FROM reviews r JOIN bookings b ON b.id = r.booking_id
        WHERE r.published_at IS NULL AND b.review_deadline <= ?`).pluck().all(nowIso);
    },
    listPublishedForListing(listingId) {
      return db.prepare(`SELECT r.*, u.name AS author_name FROM reviews r
        JOIN bookings b ON b.id = r.booking_id JOIN users u ON u.id = r.author_id
        WHERE b.listing_id = ? AND r.author_role = 'guest' AND r.published_at IS NOT NULL
        ORDER BY r.published_at DESC`).all(listingId);
    },
  };
}

module.exports = { createReviewRepository };
