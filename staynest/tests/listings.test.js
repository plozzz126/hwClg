'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./helpers');

test('регистрация: нельзя самому стать модератором, email уникален', async () => {
  const app = setup();
  const user = await app.services.auth.register({ name: 'Пётр', email: 'p@test.ru', password: 'password1', role: 'guest' });
  assert.equal(user.role, 'guest');
  await assert.rejects(
    app.services.auth.register({ name: 'Пётр', email: 'x@test.ru', password: 'password1', role: 'moderator' }),
    { status: 422 },
  );
  await assert.rejects(
    app.services.auth.register({ name: 'Пётр 2', email: 'P@test.ru', password: 'password1', role: 'host' }),
    { status: 409 },
  );
  await assert.rejects(app.services.auth.login({ email: 'p@test.ru', password: 'wrong-pass' }), { status: 401 });
});

test('объявления: создаёт только хозяин, редактирует владелец или модератор', () => {
  const app = setup();
  const host = app.createUser('host');
  const otherHost = app.createUser('host');
  const guest = app.createUser('guest');
  const moderator = app.createUser('moderator');

  assert.throws(() => app.createListing(guest), { status: 403 });
  const id = app.createListing(host);
  const listing = app.services.listings.get(id);
  assert.deepEqual(listing.rooms.map((r) => r.name), ['Кухня', 'Спальня']);

  assert.equal(app.services.listings.canEdit(otherHost, listing), false);
  assert.equal(app.services.listings.canEdit(moderator, listing), true);
  assert.throws(() => app.services.listings.delete(otherHost, id), { status: 403 });
  app.services.listings.delete(moderator, id);
  assert.throws(() => app.services.listings.get(id), { status: 404 });
});

test('объявления: понятные ошибки валидации по полям', () => {
  const app = setup();
  const host = app.createUser('host');
  assert.throws(
    () => app.createListing(host, { price_per_night: '-5', rooms: '', title: 'abc' }),
    (err) => err.status === 422 && Boolean(err.details.price_per_night && err.details.rooms && err.details.title),
  );
});

test('поиск: фильтры по городу, цене и количеству гостей', () => {
  const app = setup();
  const host = app.createUser('host');
  app.createListing(host, { city: 'Казань', price_per_night: 2000, max_guests: 2 });
  app.createListing(host, { city: 'Казань', price_per_night: 6000, max_guests: 6 });
  app.createListing(host, { city: 'Сочи', price_per_night: 4000, max_guests: 4 });

  assert.equal(app.services.listings.search({ city: 'казань' }).total, 2);
  assert.equal(app.services.listings.search({ priceMax: '4500' }).total, 2);
  assert.equal(app.services.listings.search({ guests: '5' }).total, 1);
  assert.throws(() => app.services.listings.search({ priceMin: 5000, priceMax: 100 }), { status: 400 });
});
