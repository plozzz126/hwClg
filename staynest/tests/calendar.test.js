'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./helpers');
const { buildCalendar } = require('../src/services/icsService');

function externalIcs(events) {
  return buildCalendar({ name: 'Другая площадка', now: new Date(), events });
}

function fakeFetch(responses) {
  return async (url) => {
    const r = responses[url];
    if (!r) throw new Error('сеть недоступна');
    if (r instanceof Error) throw r;
    return { ok: r.status ? r.status < 400 : true, status: r.status || 200, text: async () => r.body };
  };
}

test('календарь: ручная блокировка закрывает даты для брони, но не ставится поверх брони', () => {
  const app = setup();
  const host = app.createUser('host');
  const guest = app.createUser('guest');
  const listingId = app.createListing(host);
  const cal = app.services.calendar;

  assert.throws(() => cal.addManualBlock(guest, listingId, { startDate: '2026-03-05', endDate: '2026-03-08' }), { status: 403 });
  const blockId = cal.addManualBlock(host, listingId, { startDate: '2026-03-05', endDate: '2026-03-08', note: 'Ремонт' });
  assert.throws(
    () => app.services.bookings.create(guest, listingId, { startDate: '2026-03-07', endDate: '2026-03-09', guests: 1 }),
    (err) => err.status === 409 && /закрыто хозяином/.test(err.message),
  );

  app.services.bookings.create(guest, listingId, { startDate: '2026-03-10', endDate: '2026-03-12', guests: 1 });
  assert.throws(() => cal.addManualBlock(host, listingId, { startDate: '2026-03-11', endDate: '2026-03-15' }), /уже есть бронь/);

  cal.removeManualBlock(host, blockId);
  assert.ok(app.services.bookings.create(guest, listingId, { startDate: '2026-03-07', endDate: '2026-03-09', guests: 1 }));
});

test('календарь: состояния дней — удержано, забронировано, закрыто, свободно, прошло', () => {
  const app = setup();
  const host = app.createUser('host');
  const guest = app.createUser('guest');
  const listingId = app.createListing(host);
  const pendingId = app.services.bookings.create(guest, listingId, { startDate: '2026-03-02', endDate: '2026-03-04', guests: 1 });
  const heldId = app.services.bookings.create(guest, listingId, { startDate: '2026-03-04', endDate: '2026-03-05', guests: 1 });
  app.services.bookings.transition(heldId, 'confirm', host);
  app.services.calendar.addManualBlock(host, listingId, { startDate: '2026-03-06', endDate: '2026-03-07' });

  const states = () => Object.fromEntries(app.services.calendar.dayStates(listingId, '2026-02-28', '2026-03-08').map((d) => [d.date, d.state]));
  assert.deepEqual(states(), {
    '2026-02-28': 'past', '2026-03-01': 'free', '2026-03-02': 'hold', '2026-03-03': 'hold',
    '2026-03-04': 'booked', '2026-03-05': 'free', '2026-03-06': 'blocked', '2026-03-07': 'free',
  });

  app.clock.advanceMinutes(31); // удержание истекло — даты снова свободны ещё до срабатывания таймера
  assert.equal(states()['2026-03-02'], 'free');
  assert.equal(app.repos.bookings.findById(pendingId).status, 'pending');
});

test('импорт .ics: даты с другой площадки становятся занятыми и обновляются при синхронизации', async () => {
  const url = 'https://other.example/cal.ics';
  const responses = { [url]: { body: externalIcs([{ uid: 'x1', start: '2026-03-20', end: '2026-03-25', summary: 'Booked' }]) } };
  const { createCalendarSyncService } = require('../src/services/calendarSyncService');
  const app = setup();
  const sync = createCalendarSyncService({ ...app, fetchFn: fakeFetch(responses) });
  const host = app.createUser('host');
  const guest = app.createUser('guest');
  const listingId = app.createListing(host);
  const feedId = app.services.calendar.addFeed(host, listingId, { name: 'Другая площадка', url });
  assert.throws(() => app.services.calendar.addFeed(host, listingId, { name: 'Дубль', url }), { status: 409 });

  assert.equal(await sync.syncAll(), 1);
  assert.throws(
    () => app.services.bookings.create(guest, listingId, { startDate: '2026-03-22', endDate: '2026-03-24', guests: 1 }),
    /другой площадке/,
  );
  assert.equal(app.services.listings.search({ startDate: '2026-03-21', endDate: '2026-03-22' }).total, 0);

  // на площадке бронь отменили, появилась другая
  responses[url] = { body: externalIcs([{ uid: 'x2', start: '2026-04-01', end: '2026-04-03', summary: 'Booked' }]) };
  await sync.syncFeed(feedId);
  assert.ok(app.services.bookings.create(guest, listingId, { startDate: '2026-03-22', endDate: '2026-03-24', guests: 1 }));
  assert.equal(app.services.availability.findConflicts(listingId, '2026-04-01', '2026-04-02')[0].source, 'import');
});

test('импорт .ics: при ошибке площадки старые даты остаются занятыми, ошибка видна хозяину', async () => {
  const url = 'https://other.example/cal.ics';
  const responses = { [url]: { body: externalIcs([{ uid: 'x1', start: '2026-03-20', end: '2026-03-25', summary: 'B' }]) } };
  const { createCalendarSyncService } = require('../src/services/calendarSyncService');
  const app = setup();
  const sync = createCalendarSyncService({ ...app, fetchFn: fakeFetch(responses) });
  const host = app.createUser('host');
  const listingId = app.createListing(host);
  const feedId = app.services.calendar.addFeed(host, listingId, { name: 'Площадка', url });
  await sync.syncFeed(feedId);

  responses[url] = { status: 500, body: 'oops' };
  const result = await sync.syncFeed(feedId);
  assert.equal(result.ok, false);
  const feed = app.services.calendar.listFeeds(listingId)[0];
  assert.equal(feed.last_status, 'error');
  assert.match(feed.last_error, /500/);
  assert.equal(app.services.availability.findConflicts(listingId, '2026-03-21', '2026-03-22').length, 1);
});

test('экспорт .ics: брони и блокировки без личных данных, импорт не экспортируется, нужен токен', async () => {
  const app = setup();
  const host = app.createUser('host');
  const guest = app.createUser('guest', 'Секретный Гость');
  const listingId = app.createListing(host);
  app.services.bookings.create(guest, listingId, { startDate: '2026-03-10', endDate: '2026-03-12', guests: 1 });
  app.services.calendar.addManualBlock(host, listingId, { startDate: '2026-03-15', endDate: '2026-03-16' });
  app.repos.calendar.replaceFeedBlocks(
    { id: app.services.calendar.addFeed(host, listingId, { name: 'Ext', url: 'https://e.x/c.ics' }), listing_id: listingId },
    [{ uid: 'ext', start: '2026-03-20', end: '2026-03-21', summary: 'EXTERNAL' }], new Date().toISOString(),
  );

  const listing = app.repos.listings.findById(listingId);
  const text = app.services.calendar.exportIcs(listingId, listing.ics_token);
  assert.match(text, /DTSTART;VALUE=DATE:20260310/);
  assert.match(text, /DTSTART;VALUE=DATE:20260315/);
  assert.doesNotMatch(text, /EXTERNAL|20260320/);
  assert.doesNotMatch(text, /Секретный/);
  assert.throws(() => app.services.calendar.exportIcs(listingId, 'wrong-token'), { status: 404 });
  assert.match(app.services.calendar.exportLinks(listing).google, /^https:\/\/calendar\.google\.com\/calendar\/render\?cid=webcal/);
});
