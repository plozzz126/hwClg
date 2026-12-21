'use strict';
// «Слепые» двусторонние отзывы: пока вторая сторона не написала свой отзыв
// (или не истёк срок), текст отзыва никому, кроме автора, не показывается.
const { validate } = require('../validation');
const { conflict, forbidden } = require('../errors');

const REVIEWABLE_STATUSES = ['checked_out', 'disputed', 'completed'];
const PARTIES = 2;

function createReviewService({ db, repos, clock, bookingService }) {
  const { reviews: reviewRepo, bookings: bookingRepo } = repos;
  const nowIso = () => clock.now().toISOString();

  function canReview(booking, user) {
    const role = bookingService.roleOf(booking, user);
    if (!['guest', 'host'].includes(role)) return { ok: false, reason: 'Отзыв оставляют только гость и хозяин' };
    if (!REVIEWABLE_STATUSES.includes(booking.status)) return { ok: false, reason: 'Отзыв можно оставить после выезда' };
    if (booking.review_deadline && booking.review_deadline <= nowIso()) return { ok: false, reason: 'Срок для отзывов истёк' };
    if (reviewRepo.exists(booking.id, user.id)) return { ok: false, reason: 'Вы уже оставили отзыв' };
    return { ok: true, role };
  }

  return {
    canReview,

    leave(bookingId, user, input) {
      const data = validate(input, {
        rating: { type: 'int', label: 'Оценка', min: 1, max: 5 },
        text: { type: 'string', label: 'Текст отзыва', min: 10, max: 2000 },
      });
      return db.transaction(() => {
        const booking = bookingService.getOrFail(bookingId);
        const check = canReview(booking, user);
        if (!check.ok) throw check.reason === 'Вы уже оставили отзыв' ? conflict(check.reason) : forbidden(check.reason);

        const now = nowIso();
        reviewRepo.create({
          bookingId, authorId: user.id, authorRole: check.role,
          targetUserId: check.role === 'guest' ? booking.host_id : booking.guest_id,
          rating: data.rating, text: data.text, createdAt: now,
        });
        const both = reviewRepo.countByBooking(bookingId) >= PARTIES;
        if (both) reviewRepo.publishForBooking(bookingId, now);
        bookingRepo.addEvent({
          bookingId, type: 'review', actorId: user.id, actorRole: check.role, createdAt: now,
          message: both
            ? `${check.role === 'guest' ? 'Гость' : 'Хозяин'} оставил отзыв. Обе стороны написали отзывы — они опубликованы`
            : `${check.role === 'guest' ? 'Гость' : 'Хозяин'} оставил отзыв. Он скрыт, пока вторая сторона не напишет свой или не истечёт срок`,
        });
        return { published: both };
      })();
    },

    /** Таймер: опубликовать отзывы, у которых истёк срок ожидания второй стороны. */
    publishOverdue() {
      const now = nowIso();
      const ids = reviewRepo.findBookingsWithOverdueReviews(now);
      return db.transaction(() => {
        for (const bookingId of ids) {
          reviewRepo.publishForBooking(bookingId, now);
          bookingRepo.addEvent({
            bookingId, type: 'review', actorRole: 'system', createdAt: now,
            message: 'Срок для отзывов истёк — оставленные отзывы опубликованы',
          });
        }
        return ids.length;
      })();
    },

    /** Отзывы брони глазами конкретного пользователя: чужие неопубликованные скрыты. */
    forBooking(booking, viewer) {
      return reviewRepo.listByBooking(booking.id).map((r) => {
        const visible = Boolean(r.published_at) || r.author_id === viewer.id;
        return visible
          ? { ...r, hidden: false }
          : { id: r.id, author_role: r.author_role, author_name: r.author_name, hidden: true };
      });
    },

    listingReviews: (listingId) => reviewRepo.listPublishedForListing(listingId),
  };
}

module.exports = { createReviewService };
