'use strict';
// Спор по залогу: открывает хозяин после выезда, решает модератор.
const { validate } = require('../validation');
const { badRequest, notFound } = require('../errors');
const stateMachine = require('./bookingStateMachine');

const toIds = (value) => [...new Set((Array.isArray(value) ? value : value ? [value] : []).map(Number))].filter(Number.isInteger);

function createDisputeService({ db, repos, clock, bookingService }) {
  const { disputes: disputeRepo } = repos;

  return {
    open(bookingId, user, input) {
      const data = validate(input, {
        reason: { type: 'string', label: 'Причина спора', min: 10, max: 2000 },
        claimAmount: { type: 'int', label: 'Сумма претензии', min: 1 },
      });
      const booking = bookingService.getOrFail(bookingId);
      if (data.claimAmount > booking.deposit_amount) {
        throw badRequest(`Сумма претензии не может быть больше залога (${booking.deposit_amount} ₽)`);
      }
      // сначала право на действие, потом содержимое формы
      stateMachine.assertTransition(booking.status, 'open_dispute', bookingService.roleOf(booking, user));
      // хозяин указывает фото из акта выезда, на которых видна проблема
      const photoIds = toIds(input.photoIds);
      if (photoIds.length === 0) throw badRequest('Отметьте хотя бы одно фото из акта выезда, на котором видна проблема');
      const photos = repos.acts.findPhotosByIds(bookingId, 'checkout', photoIds);
      if (photos.length !== photoIds.length) throw badRequest('Можно ссылаться только на фото из акта выезда этой брони');
      return db.transaction(() => {
        const updated = bookingService.transition(bookingId, 'open_dispute', user, { payload: data });
        disputeRepo.create({
          bookingId, openedBy: user.id, reason: data.reason, claimAmount: data.claimAmount, photoIds,
          createdAt: clock.now().toISOString(),
        });
        return updated;
      })();
    },

    resolve(bookingId, user, input) {
      const data = validate(input, {
        withheldAmount: { type: 'int', label: 'Сумма хозяину', min: 0 },
        resolution: { type: 'string', label: 'Решение', min: 10, max: 2000 },
      });
      const booking = bookingService.getOrFail(bookingId);
      if (data.withheldAmount > booking.deposit_amount) {
        throw badRequest(`Нельзя удержать больше залога (${booking.deposit_amount} ₽)`);
      }
      return db.transaction(() => {
        const updated = bookingService.transition(bookingId, 'resolve', user, { payload: data });
        disputeRepo.resolve(bookingId, {
          resolution: data.resolution, withheldAmount: data.withheldAmount,
          resolvedBy: user.id, resolvedAt: clock.now().toISOString(),
        });
        return updated;
      })();
    },

    /** Спор с фото, на которые ссылается хозяин. */
    findByBooking(bookingId) {
      const dispute = disputeRepo.findByBooking(bookingId);
      if (!dispute) return null;
      return { ...dispute, photos: repos.acts.findPhotosByIds(bookingId, 'checkout', JSON.parse(dispute.photo_ids)) };
    },

    /** Решение спора по id спора (для API /api/disputes/:id/resolve). */
    resolveById(disputeId, user, input) {
      const dispute = disputeRepo.findById(disputeId);
      if (!dispute) throw notFound('Спор не найден');
      return this.resolve(dispute.booking_id, user, input);
    },
    listOpen: () => disputeRepo.listOpen(),
  };
}

module.exports = { createDisputeService };
