'use strict';
// Демо-данные: пользователи всех ролей и несколько квартир с фото.
// Запуск: npm run seed (только в пустую БД) или npm run seed -- --reset
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { openDatabase } = require('./connection');
const { migrate } = require('./migrate');

const DEMO_PASSWORD = 'password123';

const USERS = [
  { key: 'host', email: 'host@demo.ru', name: 'Анна (хозяйка)', role: 'host' },
  { key: 'host2', email: 'host2@demo.ru', name: 'Олег (хозяин)', role: 'host' },
  { key: 'guest', email: 'guest@demo.ru', name: 'Иван (гость)', role: 'guest' },
  { key: 'guest2', email: 'guest2@demo.ru', name: 'Мария (гостья)', role: 'guest' },
  { key: 'moderator', email: 'moder@demo.ru', name: 'Модератор', role: 'moderator' },
];

const LISTINGS = [
  {
    host: 'host', title: 'Светлая студия у Кремля', city: 'Казань', address: 'ул. Баумана, 12, кв. 5',
    price_per_night: 3200, max_guests: 2, deposit_amount: 5000, colors: ['#0f766e', '#5eead4'],
    description: 'Уютная студия в историческом центре. Рядом пешеходная улица, кафе и метро. Есть всё для короткой поездки.',
    house_rules: 'Не курить. Без вечеринок. Тишина после 23:00.',
    rooms: ['Комната', 'Кухня', 'Ванная'],
  },
  {
    host: 'host', title: 'Двушка с видом на Волгу', city: 'Казань', address: 'ул. Федосеевская, 40, кв. 81',
    price_per_night: 5400, max_guests: 4, deposit_amount: 8000, colors: ['#1d4ed8', '#93c5fd'],
    description: 'Просторная двухкомнатная квартира на 9 этаже с панорамным видом на реку. Две спальни и большая кухня.',
    house_rules: 'Можно с детьми. Без животных.',
    rooms: ['Гостиная', 'Спальня', 'Кухня', 'Ванная', 'Балкон'],
  },
  {
    host: 'host2', title: 'Лофт на Петроградке', city: 'Санкт-Петербург', address: 'Большой пр. П.С., 55, кв. 12',
    price_per_night: 6900, max_guests: 3, deposit_amount: 10000, colors: ['#7c3aed', '#c4b5fd'],
    description: 'Лофт с высокими потолками в доходном доме начала века. Рабочее место, быстрый Wi‑Fi, кофемашина.',
    house_rules: 'Не курить. Заезд после 14:00, выезд до 12:00.',
    rooms: ['Гостиная', 'Спальня', 'Кухня', 'Ванная'],
  },
  {
    host: 'host2', title: 'Апартаменты у моря', city: 'Сочи', address: 'ул. Приморская, 3, кв. 30',
    price_per_night: 4500, max_guests: 5, deposit_amount: 7000, colors: ['#b45309', '#fcd34d'],
    description: 'Пять минут до пляжа. Большая терраса, кондиционер, стиральная машина. Подходит для семьи.',
    house_rules: 'Без вечеринок. Песок с пляжа — в душе на террасе.',
    rooms: ['Гостиная', 'Спальня', 'Детская', 'Кухня', 'Ванная', 'Терраса'],
  },
];

function placeholderSvg(title, [c1, c2], n) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
  <rect width="800" height="600" fill="url(#g)"/>
  <rect x="250" y="210" width="300" height="200" rx="8" fill="#fff" fill-opacity=".25"/>
  <polygon points="230,220 400,110 570,220" fill="#fff" fill-opacity=".35"/>
  <text x="400" y="480" font-family="sans-serif" font-size="34" fill="#fff" text-anchor="middle">${title}</text>
  <text x="400" y="530" font-family="sans-serif" font-size="24" fill="#fff" fill-opacity=".8" text-anchor="middle">фото ${n}</text>
</svg>`;
}

function seedBase(db, uploadDir) {
  fs.mkdirSync(uploadDir, { recursive: true });
  const hash = bcrypt.hashSync(DEMO_PASSWORD, config.bcryptRounds);
  const users = {};
  for (const u of USERS) {
    users[u.key] = Number(db.prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(u.email, u.name, hash, u.role).lastInsertRowid);
  }

  const listings = [];
  LISTINGS.forEach((l, idx) => {
    const id = Number(db.prepare(`INSERT INTO listings
      (host_id, title, description, city, address, price_per_night, max_guests, house_rules, deposit_amount)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(users[l.host], l.title, l.description, l.city, l.address, l.price_per_night, l.max_guests,
        l.house_rules, l.deposit_amount).lastInsertRowid);
    for (let n = 1; n <= 3; n++) {
      const file = `seed-${idx + 1}-${n}.svg`;
      const colors = n === 1 ? l.colors : [l.colors[1], l.colors[0]];
      fs.writeFileSync(path.join(uploadDir, file), placeholderSvg(l.city, colors, n));
      db.prepare('INSERT INTO listing_photos (listing_id, file_name, position) VALUES (?, ?, ?)').run(id, file, n);
    }
    l.rooms.forEach((name, i) => db.prepare('INSERT INTO listing_rooms (listing_id, name, position) VALUES (?, ?, ?)').run(id, name, i));
    listings.push(id);
  });
  return { users, listings };
}

module.exports = { seedBase, DEMO_PASSWORD, USERS };

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  if (reset) {
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(config.dbPath + suffix, { force: true });
  }
  const db = openDatabase(config.dbPath);
  migrate(db);
  if (db.prepare('SELECT COUNT(*) FROM users').pluck().get() > 0) {
    console.log('В базе уже есть данные. Для пересоздания: npm run seed -- --reset');
    process.exit(0);
  }
  db.transaction(() => seedBase(db, config.uploadDir))();
  console.log('Демо-данные созданы. Пароль у всех пользователей:', DEMO_PASSWORD);
  for (const u of USERS) console.log(`  ${u.role.padEnd(9)} ${u.email}`);
}
