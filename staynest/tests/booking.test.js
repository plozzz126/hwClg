'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./helpers');
const { createScenario, photosFor, checkoutPhotoIds } = require('./flow');

test('бронь: пересекающиеся даты блокируются, соседние — разрешены', () => {
  const app = setup();
  const { listingId } = createScenario(app, { start: '2026-03-10', end: '2026-03-13' });
  const other = app.createUser('guest');

  assert.throws(
    () => app.services.bookings.create(other, listingId, { startDate: '2026-03-12', endDate: '2026-03-15', guests: 1 }),
    (err) => err.status === 409 && /уже заняты/.test(err.message),
  );
  // заезд в день выезда предыдущего гостя — можно
  const id = app.services.bookings.create(other, listingId, { startDate: '2026-03-13', endDate: '2026-03-15', guests: 1 });
  assert.ok(id);
});

test('бронь: проверки входных данных (прошлое, гости, роль)', () => {
  const app = setup();
  const host = app.createUser('host');
  const guest = app.createUser('guest');
  const listingId = app.createListing(host, { max_guests: 2 });
  const create = (u, input) => app.services.bookings.create(u, listingId, input);

  assert.throws(() => create(guest, { startDate: '2026-02-01', endDate: '2026-02-03', guests: 1 }), /в прошлом/);
  assert.throws(() => create(guest, { startDate: '2026-03-05', endDate: '2026-03-05', guests: 1 }), /позже даты заезда/);
  assert.throws(() => create(guest, { startDate: '2026-03-05', endDate: '2026-03-07', guests: 3 }), /не больше 2 гостей/);
  assert.throws(() => create(host, { startDate: '2026-03-05', endDate: '2026-03-07', guests: 1 }), { status: 403 });
  assert.throws(() => create(guest, { startDate: 'завтра', guests: 1 }), { status: 422 });
});

test('удержание дат: снимается по таймеру и даты снова свободны', () => {
  const app = setup();
  const { listingId, bookingId } = createScenario(app);
  const other = app.createUser('guest');

  app.clock.advanceMinutes(29);
  assert.equal(app.services.bookings.expireHolds(), 0);
  app.clock.advanceMinutes(2);
  // просроченное удержание уже не мешает, даже если таймер ещё не сработал
  assert.equal(app.services.availability.findConflicts(listingId, '2026-03-10', '2026-03-13').length, 0);
  assert.equal(app.services.bookings.expireHolds(), 1);

  const booking = app.repos.bookings.findById(bookingId);
  assert.equal(booking.status, 'cancelled');
  const last = app.services.bookings.timeline(bookingId).at(-1);
  assert.equal(last.actor_role, 'system');
  assert.ok(app.services.bookings.create(other, listingId, { startDate: '2026-03-10', endDate: '2026-03-13', guests: 1 }));
});

test('заселение: без полного фото-акта нельзя, каждый переход пишется в журнал', () => {
  const app = setup();
  const { bookingId, guest, host, steps } = createScenario(app);
  steps.confirm();

  assert.throws(() => app.services.bookings.transition(bookingId, 'checkin', guest), { code: 'REQUIREMENT_MISSING' });
  const oneRoom = photosFor(app, bookingId, 'in', 3).slice(0, 3);
  assert.throws(() => app.services.acts.submit(bookingId, guest, 'checkin', { photos: oneRoom }), /нет фото комнат/);
  assert.throws(() => app.services.acts.submit(bookingId, guest, 'checkin', { photos: photosFor(app, bookingId, 'in', 1) }), /минимум 3 фото/);
  assert.throws(() => app.services.acts.submit(bookingId, host, 'checkin', { photos: photosFor(app, bookingId, 'in') }), { status: 403 });
  assert.equal(app.repos.acts.exists(bookingId, 'checkin'), false, 'неудачная попытка не оставила акт');

  steps.checkIn();
  steps.checkOut();
  const statuses = app.services.bookings.timeline(bookingId).filter((e) => e.type === 'status').map((e) => e.to_status);
  assert.deepEqual(statuses, ['held', 'active', 'checked_out']);

  const { rooms } = app.services.acts.comparison(bookingId);
  assert.deepEqual(rooms.map((r) => [r.room, r.before.length, r.after.length, r.paired]),
    [['Кухня', 2, 2, true], ['Спальня', 2, 2, true]]);
  // время съёмки — серверное (управляемые часы теста), а не из браузера
  assert.equal(rooms[0].before[0].taken_at, app.services.acts.getActs(bookingId).checkin.created_at);
});

test('залог: автоматический возврат по таймеру', () => {
  const app = setup();
  const { bookingId, steps } = createScenario(app);
  steps.toCheckedOut();

  app.clock.advanceHours(47);
  assert.equal(app.services.bookings.autoReleaseDeposits(), 0);
  app.clock.advanceHours(2);
  assert.equal(app.services.bookings.autoReleaseDeposits(), 1);
  const booking = app.repos.bookings.findById(bookingId);
  assert.equal(booking.status, 'completed');
  assert.equal(booking.deposit_status, 'refunded');
});

test('спор: останавливает автовозврат, решает только модератор', () => {
  const app = setup();
  const { bookingId, guest, host, moderator, steps } = createScenario(app);
  steps.toCheckedOut();

  assert.throws(() => app.services.disputes.open(bookingId, guest, { reason: 'Хочу оспорить', claimAmount: 100 }), { status: 403 });
  // в обход формы (например, через API) спор без причины и суммы не открыть
  assert.throws(() => app.services.bookings.transition(bookingId, 'open_dispute', host), { status: 400 });
  assert.throws(() => app.services.disputes.open(bookingId, host, { reason: 'Разбита ваза в гостиной', claimAmount: 999999 }), /больше залога/);
  assert.throws(() => app.services.disputes.open(bookingId, host, { reason: 'Разбита ваза в гостиной', claimAmount: 2000 }), /Отметьте хотя бы одно фото/);
  const checkinPhotoId = app.services.acts.getActs(bookingId).checkin.photos[0].id;
  assert.throws(() => app.services.disputes.open(bookingId, host, { reason: 'Разбита ваза в гостиной', claimAmount: 2000, photoIds: [checkinPhotoId] }), /акта выезда/);
  app.services.disputes.open(bookingId, host, { reason: 'Разбита ваза в гостиной', claimAmount: 2000, photoIds: checkoutPhotoIds(app, bookingId).slice(0, 2) });
  assert.equal(app.services.disputes.findByBooking(bookingId).photos.length, 2);

  app.clock.advanceHours(100);
  assert.equal(app.services.bookings.autoReleaseDeposits(), 0, 'в споре автовозврата нет');
  assert.throws(() => app.services.disputes.resolve(bookingId, host, { withheldAmount: 2000, resolution: 'Сам себе решил' }), { status: 403 });

  const disputeId = app.services.disputes.findByBooking(bookingId).id;
  app.services.disputes.resolveById(disputeId, moderator, { withheldAmount: 1500, resolution: 'Ущерб подтверждён частично по фото' });
  const booking = app.repos.bookings.findById(bookingId);
  assert.equal(booking.status, 'completed');
  assert.equal(booking.deposit_status, 'partially_withheld');
  assert.equal(booking.deposit_withheld, 1500);
  assert.equal(app.services.disputes.findByBooking(bookingId).status, 'resolved');
});

test('слепые отзывы: скрыты до второго отзыва, затем публикуются оба', () => {
  const app = setup();
  const { bookingId, guest, host, steps } = createScenario(app);
  assert.throws(() => app.services.reviews.leave(bookingId, guest, { rating: 5, text: 'Всё отлично, спасибо!' }), /после выезда/);
  steps.toCheckedOut();

  app.services.reviews.leave(bookingId, guest, { rating: 5, text: 'Всё отлично, спасибо!' });
  const booking = app.repos.bookings.findById(bookingId);
  const hostView = app.services.reviews.forBooking(booking, host);
  assert.equal(hostView[0].hidden, true);
  assert.equal(hostView[0].text, undefined, 'текст скрытого отзыва не уходит в шаблон');
  assert.throws(() => app.services.reviews.leave(bookingId, guest, { rating: 1, text: 'Передумал, всё плохо' }), { status: 409 });

  const result = app.services.reviews.leave(bookingId, host, { rating: 4, text: 'Аккуратный гость, рекомендую' });
  assert.equal(result.published, true);
  assert.ok(app.services.reviews.forBooking(booking, host).every((r) => !r.hidden));
  assert.equal(app.services.reviews.listingReviews(booking.listing_id).length, 1);
});

test('слепые отзывы: публикуются по истечении срока, после срока писать нельзя', () => {
  const app = setup();
  const { bookingId, guest, host, steps } = createScenario(app);
  steps.toCheckedOut();
  app.services.reviews.leave(bookingId, guest, { rating: 3, text: 'Нормально, но шумно' });

  app.clock.advanceDays(15);
  assert.equal(app.services.reviews.publishOverdue(), 1);
  const booking = app.repos.bookings.findById(bookingId);
  assert.equal(app.services.reviews.forBooking(booking, host)[0].hidden, false);
  assert.throws(() => app.services.reviews.leave(bookingId, host, { rating: 5, text: 'Поздно, но напишу' }), /истёк/);
});
