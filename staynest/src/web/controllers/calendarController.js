'use strict';
const { validate } = require('../../validation');
const { addDays, today, diffDays } = require('../../utils/dates');
const { buildCalendar } = require('../../services/icsService');
const { badRequest } = require('../../errors');

const MAX_API_DAYS = 366;
const DEFAULT_API_DAYS = 60;

function createCalendarController({ services, clock, config }) {
  const { calendar, calendarSync } = services;
  const backToListing = (res, listingId) => res.redirect(303, `/listings/${listingId}#calendar`);

  return {
    exportIcs(req, res) {
      const text = calendar.exportIcs(Number(req.params.id), req.params.token);
      res.set('Content-Type', 'text/calendar; charset=utf-8');
      res.set('Content-Disposition', `inline; filename="listing-${req.params.id}.ics"`);
      res.set('Cache-Control', 'no-cache');
      res.send(text);
    },

    apiAvailability(req, res) {
      const q = validate(req.query, {
        from: { type: 'date', label: 'from', optional: true },
        to: { type: 'date', label: 'to', optional: true },
      });
      const from = q.from || today(clock);
      const to = q.to || addDays(from, DEFAULT_API_DAYS);
      if (to <= from || diffDays(from, to) > MAX_API_DAYS) throw badRequest(`Период: от 1 до ${MAX_API_DAYS} дней`);
      services.listings.get(Number(req.params.id)); // 404, если квартиры нет
      res.json({ listingId: Number(req.params.id), from, to, days: calendar.dayStates(Number(req.params.id), from, to) });
    },

    addBlock(req, res) {
      calendar.addManualBlock(req.user, Number(req.params.id), req.body);
      req.flash('success', 'Даты закрыты для бронирования');
      backToListing(res, req.params.id);
    },

    removeBlock(req, res) {
      const listingId = calendar.removeManualBlock(req.user, Number(req.params.id));
      req.flash('success', 'Блокировка снята');
      backToListing(res, listingId);
    },

    async addFeed(req, res) {
      const feedId = calendar.addFeed(req.user, Number(req.params.id), req.body);
      const result = await calendarSync.syncFeed(feedId);
      if (result.ok) req.flash('success', `Календарь подключён, импортировано периодов: ${result.count}`);
      else req.flash('error', `Календарь подключён, но загрузить его не удалось: ${result.error}`);
      backToListing(res, req.params.id);
    },

    removeFeed(req, res) {
      const listingId = calendar.removeFeed(req.user, Number(req.params.id));
      req.flash('success', 'Внешний календарь отключён, его даты освобождены');
      backToListing(res, listingId);
    },

    async syncFeed(req, res) {
      const feed = calendar.getFeedForOwner(req.user, Number(req.params.id));
      const result = await calendarSync.syncFeed(feed.id);
      if (result.ok) req.flash('success', `Синхронизировано, занятых периодов: ${result.count}`);
      else req.flash('error', `Не удалось синхронизировать: ${result.error}`);
      backToListing(res, feed.listing_id);
    },

    regenerateToken(req, res) {
      calendar.regenerateToken(req.user, Number(req.params.id));
      req.flash('success', 'Ссылка на календарь обновлена. Старая ссылка больше не работает.');
      backToListing(res, req.params.id);
    },

    /**
     * Демонстрационный «календарь другой площадки»: занятые даты считаются от
     * сегодняшнего дня, чтобы импорт было видно на защите в любой день.
     */
    demoExternalIcs(req, res) {
      const base = today(clock);
      const events = [
        { uid: 'demo-1@other-platform', start: addDays(base, 18), end: addDays(base, 21), summary: 'Reserved (Other platform)' },
        { uid: 'demo-2@other-platform', start: addDays(base, 33), end: addDays(base, 35), summary: 'Reserved (Other platform)' },
      ];
      res.set('Content-Type', 'text/calendar; charset=utf-8');
      res.send(buildCalendar({ name: 'Другая площадка (демо)', events, now: clock.now() }));
    },

    demoEnabled: config.demoExternalCalendar,
  };
}

module.exports = { createCalendarController };
