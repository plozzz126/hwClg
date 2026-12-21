'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildCalendar, parseCalendar, foldLine } = require('../src/services/icsService');

test('iCal: экспорт и обратный разбор дают те же периоды', () => {
  const text = buildCalendar({
    name: 'Квартира; тест, с запятой',
    now: new Date('2026-03-01T10:00:00Z'),
    events: [
      { uid: 'booking-1@test', start: '2026-03-10', end: '2026-03-13', summary: 'Забронировано' },
      { uid: 'block-2@test', start: '2026-04-01', end: '2026-04-02', summary: 'Закрыто', tentative: true },
    ],
  });
  assert.match(text, /^BEGIN:VCALENDAR\r\n/);
  assert.match(text, /DTSTART;VALUE=DATE:20260310\r\n/);
  assert.match(text, /X-WR-CALNAME:Квартира\; тест\\, с запятой/);
  assert.deepEqual(parseCalendar(text).map((e) => [e.uid, e.start, e.end]), [
    ['booking-1@test', '2026-03-10', '2026-03-13'],
    ['block-2@test', '2026-04-01', '2026-04-02'],
  ]);
});

test('iCal: длинные строки переносятся по 75 байт, не ломая кириллицу', () => {
  const folded = foldLine(`SUMMARY:${'Очень длинное название события '.repeat(5)}`);
  for (const line of folded.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75);
  assert.equal(folded.replace(/\r\n /g, ''), `SUMMARY:${'Очень длинное название события '.repeat(5)}`);
});

test('iCal: импорт календаря другой площадки (время, перенос строк, отмена, без DTEND)', () => {
  const external = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Other//EN',
    'BEGIN:VEVENT', 'UID:a1', 'DTSTART;TZID=Europe/Moscow:20260320T150000', 'DTEND;TZID=Europe/Moscow:20260323T120000',
    'SUMMARY:Reserved by', ' Other Platform', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a2', 'DTSTART;VALUE=DATE:20260401', 'STATUS:CANCELLED', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a3', 'DTSTART:20260405T100000Z', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\n');
  assert.deepEqual(parseCalendar(external), [
    { uid: 'a1', start: '2026-03-20', end: '2026-03-23', summary: 'Reserved byOther Platform' },
    { uid: 'a3', start: '2026-04-05', end: '2026-04-06', summary: '' },
  ]);
  assert.throws(() => parseCalendar('<html>не календарь</html>'), /не файл календаря/);
});
