'use strict';
const bcrypt = require('bcryptjs');
const baseConfig = require('../src/config');
const { openDatabase } = require('../src/db/connection');
const { migrate } = require('../src/db/migrate');
const { fakeClock } = require('../src/utils/clock');
const { nullFileStorage } = require('../src/services/fileStorage');
const { createContainer } = require('../src/container');

const TEST_NOW = '2026-03-01T10:00:00.000Z';

/** Новая изолированная среда: БД в памяти, управляемые часы, без файлов на диске. */
function setup({ now = TEST_NOW, config: overrides = {} } = {}) {
  const db = openDatabase(':memory:');
  migrate(db);
  const clock = fakeClock(now);
  const config = { ...baseConfig, bcryptRounds: 4, holdMinutes: 30, depositRefundMinutes: 48 * 60, minActPhotos: 3, reviewWindowDays: 14, maxNights: 60, ...overrides };
  const container = createContainer({ config, db, clock, fileStorage: nullFileStorage });

  let counter = 0;
  function createUser(role, name = `${role} ${++counter}`) {
    const email = `${role}${counter}-${Math.random().toString(36).slice(2, 8)}@test.ru`;
    const id = container.repos.users.create({ email, name, passwordHash: bcrypt.hashSync('x', 4), role });
    return container.repos.users.findById(id);
  }

  function createListing(host, overridesListing = {}) {
    return container.services.listings.create(host, {
      title: 'Тестовая квартира',
      description: 'Описание тестовой квартиры, достаточно длинное.',
      city: 'Казань',
      address: 'ул. Тестовая, 1',
      price_per_night: 3000,
      max_guests: 3,
      deposit_amount: 5000,
      rooms: 'Кухня\nСпальня',
      ...overridesListing,
    }, ['photo.jpg']);
  }

  return { ...container, clock, createUser, createListing };
}

module.exports = { setup, TEST_NOW };
