'use strict';
// Календарь занятости квартиры: сетка по месяцам, ручная блокировка дат,
// подключение внешних календарей и экспорт в iCal.
const crypto = require('node:crypto');
const { validate } = require('../validation');
const { badRequest, forbidden, notFound, conflict } = require('../errors');
const { addDays, today, toDate, toDateString } = require('../utils/dates');
const ics = require('./icsService');

// Приоритет состояний дня: если на день приходится несколько источников, показываем главный
const STATE_PRIORITY = ['booked', 'hold', 'external', 'blocked'];
const STATE_LABELS = Object.freeze({
  free: 'Свободно', hold: 'Удержано (ждёт подтверждения)', booked: 'Забронировано',
  blocked: 'Закрыто хозяином', external: 'Занято на другой площадке', past: 'Прошедшая дата',
});
const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август',
  'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MAX_EXPORT_PAST_DAYS = 30;

const newToken = () => crypto.randomBytes(16).toString('hex');

function createCalendarService({ db, repos, clock, config, availability }) {
  const { calendar: calendarRepo, bookings: bookingRepo, listings: listingRepo } = repos;
  const nowIso = () => clock.now().toISOString();

  function listingOrFail(id) {
    const listing = listingRepo.findById(id);
    if (!listing) throw notFound('Объявление не найдено');
    return listing;
  }

  function assertOwner(user, listing) {
    if (!user || (user.id !== listing.host_id && user.role !== 'moderator')) {
      throw forbidden('Календарём управляет только хозяин квартиры');
    }
  }

  /** Состояние каждого дня (ночи) в [from, to): Map<'YYYY-MM-DD', {state, hint}>. */
  function dayStates(listingId, from, to) {
    const states = new Map();
    const mark = (start, end, state, hint) => {
      for (let d = start < from ? from : start; d < end && d < to; d = addDays(d, 1)) {
        const prev = states.get(d);
        if (!prev || STATE_PRIORITY.indexOf(state) < STATE_PRIORITY.indexOf(prev.state)) states.set(d, { state, hint });
      }
    };
    for (const b of bookingRepo.listOccupyingInRange(listingId, from, to, nowIso())) {
      if (b.status === 'pending') mark(b.start_date, b.end_date, 'hold', `Удержано до ${b.hold_expires_at}`);
      else mark(b.start_date, b.end_date, 'booked', 'Забронировано');
    }
    for (const bl of calendarRepo.listBlocksInRange(listingId, from, to)) {
      if (bl.source === 'manual') mark(bl.start_date, bl.end_date, 'blocked', bl.note || STATE_LABELS.blocked);
      else mark(bl.start_date, bl.end_date, 'external', `${bl.feed_name}: ${bl.note || 'занято'}`);
    }
    const todayStr = today(clock);
    const result = [];
    for (let d = from; d < to; d = addDays(d, 1)) {
      const s = states.get(d);
      result.push({ date: d, state: d < todayStr ? 'past' : s ? s.state : 'free', hint: s ? s.hint : '' });
    }
    return result;
  }

  /** Сетка месяцев для отрисовки календаря (неделя начинается с понедельника). */
  function months(listingId, startMonth, count = config.calendarMonths) {
    const first = /^\d{4}-\d{2}$/.test(startMonth || '') ? `${startMonth}-01` : `${today(clock).slice(0, 7)}-01`;
    const result = [];
    let monthStart = first;
    for (let i = 0; i < count; i++) {
      const d = toDate(monthStart);
      const next = toDateString(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)));
      const days = dayStates(listingId, monthStart, next);
      const offset = (d.getUTCDay() + 6) % 7;
      const cells = [...Array(offset).fill(null), ...days];
      while (cells.length % 7) cells.push(null);
      result.push({ title: `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`, key: monthStart.slice(0, 7), cells });
      monthStart = next;
    }
    const prev = toDate(first);
    return {
      months: result,
      prevMonth: toDateString(new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() - 1, 1))).slice(0, 7),
      nextMonth: monthStart.slice(0, 7),
      isCurrent: first.slice(0, 7) <= today(clock).slice(0, 7),
    };
  }

  return {
    STATE_LABELS,
    dayStates,
    months,

    addManualBlock(user, listingId, input) {
      const listing = listingOrFail(listingId);
      assertOwner(user, listing);
      const data = validate(input, {
        startDate: { type: 'date', label: 'С какого дня' },
        endDate: { type: 'date', label: 'По какой день (не включительно)' },
        note: { type: 'string', label: 'Причина', max: 200, optional: true, default: '' },
      });
      if (data.startDate < today(clock)) throw badRequest('Нельзя закрыть даты в прошлом');
      if (data.endDate <= data.startDate) throw badRequest('Конец периода должен быть позже начала');
      return db.transaction(() => {
        // нельзя закрыть даты поверх чужой брони: сначала её нужно отменить
        const bookingsInside = availability.findConflicts(listingId, data.startDate, data.endDate, { ignoreBlocks: true });
        if (bookingsInside.length) {
          throw conflict(`На эти даты уже есть бронь (${bookingsInside.map((c) => `${c.start} — ${c.end}`).join(', ')})`);
        }
        return calendarRepo.addBlock({
          listingId, startDate: data.startDate, endDate: data.endDate, source: 'manual', note: data.note, createdAt: nowIso(),
        });
      })();
    },

    removeManualBlock(user, blockId) {
      const block = calendarRepo.findBlock(blockId);
      if (!block) throw notFound('Блокировка не найдена');
      assertOwner(user, listingOrFail(block.listing_id));
      if (block.source !== 'manual') throw badRequest('Импортированные даты меняются только во внешнем календаре');
      calendarRepo.deleteBlock(blockId);
      return block.listing_id;
    },

    listManualBlocks: (listingId) => calendarRepo.listManualBlocks(listingId, today(clock)),

    addFeed(user, listingId, input) {
      const listing = listingOrFail(listingId);
      assertOwner(user, listing);
      const data = validate(input, {
        name: { type: 'string', label: 'Название площадки', min: 2, max: 60 },
        url: { type: 'url', label: 'Ссылка на .ics' },
      });
      if (calendarRepo.feedExists(listingId, data.url)) throw conflict('Этот календарь уже подключён');
      return calendarRepo.createFeed({ listingId, name: data.name, url: data.url, createdAt: nowIso() });
    },

    removeFeed(user, feedId) {
      const feed = calendarRepo.findFeed(feedId);
      if (!feed) throw notFound('Календарь не найден');
      assertOwner(user, listingOrFail(feed.listing_id));
      calendarRepo.deleteFeed(feedId); // импортированные даты удалятся каскадом
      return feed.listing_id;
    },

    getFeedForOwner(user, feedId) {
      const feed = calendarRepo.findFeed(feedId);
      if (!feed) throw notFound('Календарь не найден');
      assertOwner(user, listingOrFail(feed.listing_id));
      return feed;
    },

    listFeeds: (listingId) => calendarRepo.listFeeds(listingId),

    /** Ссылки экспорта: .ics, webcal:// и «добавить в Google Calendar». */
    exportLinks(listing) {
      const url = `${config.baseUrl}/calendar/${listing.id}/${listing.ics_token}.ics`;
      const webcal = url.replace(/^https?:\/\//, 'webcal://');
      return { url, webcal, google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}` };
    },

    regenerateToken(user, listingId) {
      const listing = listingOrFail(listingId);
      assertOwner(user, listing);
      listingRepo.setIcsToken(listingId, newToken());
    },

    /**
     * Текст .ics для квартиры. Наружу уходят брони, удержания и ручные блокировки
     * (без личных данных гостей). Импортированные даты не экспортируются, чтобы
     * площадки не «пересылали» друг другу одни и те же события по кругу.
     */
    exportIcs(listingId, token) {
      const listing = listingRepo.findById(listingId);
      if (!listing || !token || listing.ics_token !== token) throw notFound('Календарь не найден');
      const from = addDays(today(clock), -MAX_EXPORT_PAST_DAYS);
      const farFuture = addDays(today(clock), 3 * 365);
      const host = new URL(config.baseUrl).hostname;
      const events = [
        ...bookingRepo.listOccupyingInRange(listingId, from, farFuture, nowIso()).map((b) => ({
          uid: `booking-${b.id}@${host}`, start: b.start_date, end: b.end_date,
          summary: b.status === 'pending' ? 'Удержано (ждёт подтверждения)' : 'Забронировано',
          tentative: b.status === 'pending',
        })),
        ...calendarRepo.listBlocksInRange(listingId, from, farFuture).filter((b) => b.source === 'manual').map((b) => ({
          uid: `block-${b.id}@${host}`, start: b.start_date, end: b.end_date, summary: 'Закрыто хозяином',
        })),
      ];
      return ics.buildCalendar({ name: `StayNest: ${listing.title}`, events, now: clock.now() });
    },
  };
}

module.exports = { createCalendarService, STATE_LABELS };
