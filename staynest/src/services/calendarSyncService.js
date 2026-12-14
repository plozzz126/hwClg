'use strict';
// Импорт внешних календарей (.ics) по расписанию: даты, занятые на другой
// площадке, становятся занятыми и у нас. fetch передаётся зависимостью,
// поэтому в тестах сеть не нужна.
const { parseCalendar } = require('./icsService');
const { addDays, today } = require('../utils/dates');

const MAX_ICS_BYTES = 2 * 1024 * 1024;
const MAX_EVENTS = 2000;

function createCalendarSyncService({ db, repos, clock, config, fetchFn = globalThis.fetch }) {
  const { calendar: calendarRepo } = repos;

  async function download(url) {
    const res = await fetchFn(url, {
      signal: AbortSignal.timeout(config.icsFetchTimeoutMs),
      headers: { Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.1' },
    });
    if (!res.ok) throw new Error(`Площадка ответила кодом ${res.status}`);
    const text = await res.text();
    if (Buffer.byteLength(text) > MAX_ICS_BYTES) throw new Error('Файл календаря слишком большой');
    return text;
  }

  async function syncFeed(feedId) {
    const feed = calendarRepo.findFeed(feedId);
    if (!feed) return { ok: false, error: 'Календарь не найден' };
    const syncedAt = clock.now().toISOString();
    try {
      const text = await download(feed.url);
      // прошедшие события не нужны: оставляем то, что заканчивается не раньше вчерашнего дня
      const minEnd = addDays(today(clock), -1);
      const events = parseCalendar(text).filter((e) => e.end >= minEnd).slice(0, MAX_EVENTS);
      db.transaction(() => {
        calendarRepo.replaceFeedBlocks(feed, events, syncedAt);
        calendarRepo.updateFeedStatus(feed.id, { status: 'ok', syncedAt, eventsCount: events.length });
      })();
      return { ok: true, count: events.length };
    } catch (err) {
      // старые импортированные даты оставляем: лучше перестраховаться, чем открыть занятые дни
      const error = err.name === 'TimeoutError' ? 'Площадка не ответила вовремя' : err.message;
      calendarRepo.updateFeedStatus(feed.id, { status: 'error', error, syncedAt });
      return { ok: false, error };
    }
  }

  return {
    syncFeed,
    /** Синхронизировать все подключённые календари. Возвращает число успешных. */
    async syncAll() {
      let ok = 0;
      for (const id of calendarRepo.listAllFeedIds()) {
        if ((await syncFeed(id)).ok) ok += 1;
      }
      return ok;
    },
  };
}

module.exports = { createCalendarSyncService };
