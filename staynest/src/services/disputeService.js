'use strict';
// Спор по залогу: открывает хозяин после выезда, решает модератор.
const { validate } = require('../validation');
const { badRequest } = require('../errors');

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
      return db.transaction(() => {
        const updated = bookingService.transition(bookingId, 'open_dispute', user, { payload: data });
        disputeRepo.create({
          bookingId, openedBy: user.id, reason: data.reason, claimAmount: data.claimAmount,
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
        const updated = bookingService.transition(bookingId, 'resolve_dispute', user, { payload: data });
        disputeRepo.resolve(bookingId, {
          resolution: data.resolution, withheldAmount: data.withheldAmount,
          resolvedBy: user.id, resolvedAt: clock.now().toISOString(),
        });
        return updated;
      })();
    },

    findByBooking: (bookingId) => disputeRepo.findByBooking(bookingId),
    listOpen: () => disputeRepo.listOpen(),
  };
}

module.exports = { createDisputeService };
