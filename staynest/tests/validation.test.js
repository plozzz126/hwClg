'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validate } = require('../src/validation');
const { ValidationError } = require('../src/errors');
const { rangesOverlap, isDateString, diffDays, addDays } = require('../src/utils/dates');

test('validate: собирает ошибки по всем полям сразу', () => {
  const schema = {
    name: { type: 'string', label: 'Имя', min: 2 },
    age: { type: 'int', label: 'Возраст', min: 18 },
    email: { type: 'email', label: 'Email' },
  };
  try {
    validate({ name: 'А', age: '10', email: 'плохой' }, schema);
    assert.fail('должна быть ошибка');
  } catch (err) {
    assert.ok(err instanceof ValidationError);
    assert.equal(err.status, 422);
    assert.deepEqual(Object.keys(err.details).sort(), ['age', 'email', 'name']);
  }
});

test('validate: приводит типы, обрезает пробелы и подставляет значения по умолчанию', () => {
  const value = validate(
    { count: ' 5 ', email: ' A@B.RU ' },
    {
      count: { type: 'int', label: 'Кол-во' },
      email: { type: 'email', label: 'Email' },
      note: { type: 'string', label: 'Заметка', optional: true, default: '' },
    },
  );
  assert.deepEqual(value, { count: 5, email: 'a@b.ru', note: '' });
});

test('dates: проверка формата и несуществующих дат', () => {
  assert.equal(isDateString('2026-02-28'), true);
  assert.equal(isDateString('2026-02-30'), false);
  assert.equal(isDateString('28.02.2026'), false);
  assert.equal(diffDays('2026-02-27', '2026-03-02'), 3);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('rangesOverlap: дата выезда не входит в бронь', () => {
  assert.equal(rangesOverlap('2026-05-01', '2026-05-05', '2026-05-04', '2026-05-07'), true);
  assert.equal(rangesOverlap('2026-05-01', '2026-05-05', '2026-05-05', '2026-05-07'), false, 'выезд и заезд в один день — не пересечение');
  assert.equal(rangesOverlap('2026-05-02', '2026-05-03', '2026-05-01', '2026-05-10'), true, 'вложенный интервал');
});
