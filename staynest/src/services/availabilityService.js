'use strict';
// Отвечает на один вопрос: свободны ли даты у квартиры. Источники занятости:
// брони (включая временные удержания), ручные блокировки хозяина и даты,
// импортированные из внешних календарей. Используется при создании брони
// (защита от двойной брони), ручной блокировке и в поиске по датам.
const { conflict } = require('../errors');
const { OCCUPYING_SQL } = require('../repositories/bookingRepository');

const SOURCE_LABELS = Object.freeze({
  booking: 'бронь',
  hold: 'временное удержание',
  manual: 'закрыто хозяином',
  import: 'занято на другой площадке',
});

function createAvailabilityService({ bookingRepo, calendarRepo, clock }) {
  const nowIso = () => clock.now().toISOString();

  return {
    SOURCE_LABELS,

    /** Все пересечения [start, end) с занятыми датами. */
    findConflicts(listingId, start, end, { excludeBookingId = 0, ignoreBlocks = false } = {}) {
      const bookings = bookingRepo.findOverlapping(listingId, start, end, nowIso(), excludeBookingId)
        .map((b) => ({ source: b.status === 'pending' ? 'hold' : 'booking', start: b.start_date, end: b.end_date }));
      const blocks = ignoreBlocks ? [] : calendarRepo.findOverlappingBlocks(listingId, start, end)
        .map((b) => ({ source: b.source, start: b.start_date, end: b.end_date }));
      return [...bookings, ...blocks].sort((a, b) => a.start.localeCompare(b.start));
    },

    /** Бросает 409, если даты заняты. Вызывать внутри транзакции записи. */
    assertAvailable(listingId, start, end, options) {
      const conflicts = this.findConflicts(listingId, start, end, options);
      if (conflicts.length > 0) {
        const list = conflicts.map((c) => `${c.start} — ${c.end} (${SOURCE_LABELS[c.source]})`).join(', ');
        throw conflict(`Эти даты уже заняты: ${list}. Выберите другие даты в календаре.`, { conflicts });
      }
    },

    /** SQL-фрагмент для поиска: квартира свободна на [start, end). */
    freeListingsFilter(start, end) {
      return {
        sql: `NOT EXISTS (SELECT 1 FROM bookings b WHERE b.listing_id = l.id
                AND ${OCCUPYING_SQL.replaceAll('@now', '@busyNow')}
                AND b.start_date < @busyEnd AND @busyStart < b.end_date)
              AND NOT EXISTS (SELECT 1 FROM calendar_blocks cb WHERE cb.listing_id = l.id
                AND cb.start_date < @busyEnd AND @busyStart < cb.end_date)`,
        params: { busyStart: start, busyEnd: end, busyNow: nowIso() },
      };
    },

    hasOpenBookings(listingId) {
      return bookingRepo.hasOpen(listingId);
    },
  };
}

module.exports = { createAvailabilityService, SOURCE_LABELS };
