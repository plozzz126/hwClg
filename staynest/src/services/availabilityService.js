'use strict';
// Отвечает на один вопрос: свободны ли даты у квартиры. Используется при
// создании брони (защита от двойной брони) и в поиске по датам.
const { conflict } = require('../errors');
const { OCCUPYING_SQL } = require('../repositories/bookingRepository');

function formatRange(start, end) {
  return `${start} — ${end}`;
}

function createAvailabilityService({ bookingRepo, clock }) {
  const nowIso = () => clock.now().toISOString();

  return {
    /** Все пересечения выбранного диапазона с занятыми датами. */
    findConflicts(listingId, start, end, { excludeBookingId = 0 } = {}) {
      return bookingRepo.findOverlapping(listingId, start, end, nowIso(), excludeBookingId)
        .map((b) => ({ source: b.status === 'pending' ? 'hold' : 'booking', start: b.start_date, end: b.end_date }));
    },

    /** Бросает 409, если даты заняты. Вызывать внутри транзакции создания брони. */
    assertAvailable(listingId, start, end, options) {
      const conflicts = this.findConflicts(listingId, start, end, options);
      if (conflicts.length > 0) {
        const list = conflicts.map((c) => formatRange(c.start, c.end)).join(', ');
        throw conflict(`Эти даты уже заняты (${list}). Выберите другие даты в календаре.`, { conflicts });
      }
    },

    /** SQL-фрагмент для поиска: квартира свободна на [start, end). */
    freeListingsFilter(start, end) {
      return {
        sql: `NOT EXISTS (SELECT 1 FROM bookings b WHERE b.listing_id = l.id
               AND ${OCCUPYING_SQL.replaceAll('@now', '@busyNow')}
               AND b.start_date < @busyEnd AND @busyStart < b.end_date)`,
        params: { busyStart: start, busyEnd: end, busyNow: nowIso() },
      };
    },

    hasOpenBookings(listingId) {
      return bookingRepo.hasOpen(listingId);
    },
  };
}

module.exports = { createAvailabilityService };
