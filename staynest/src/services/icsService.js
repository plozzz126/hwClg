'use strict';
// Чтение и запись календарей iCalendar (RFC 5545) без сторонних библиотек.
// Нас интересуют только события «весь день»: DTSTART/DTEND как даты.
const { addDays } = require('../utils/dates');

const MAX_LINE_OCTETS = 75;

function escapeText(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function unescapeText(value) {
  return value.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
}

/** Перенос длинных строк: не больше 75 байт, не разрывая символы UTF-8. */
function foldLine(line) {
  if (Buffer.byteLength(line) <= MAX_LINE_OCTETS) return line;
  const parts = [];
  let current = '';
  let limit = MAX_LINE_OCTETS;
  for (const ch of line) {
    if (Buffer.byteLength(current + ch) > limit) {
      parts.push(current);
      current = '';
      limit = MAX_LINE_OCTETS - 1; // у продолжения первый байт — пробел
    }
    current += ch;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

const compactDate = (dateStr) => dateStr.replace(/-/g, '');
const compactDateTime = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * @param {{ name: string, events: Array<{uid, start, end, summary, tentative?}>, now: Date }} calendar
 */
function buildCalendar({ name, events, now }) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//StayNest//Apartment Calendar//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`,
  ];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${compactDateTime(now)}`,
      `DTSTART;VALUE=DATE:${compactDate(e.start)}`,
      `DTEND;VALUE=DATE:${compactDate(e.end)}`,
      `SUMMARY:${escapeText(e.summary)}`,
      `STATUS:${e.tentative ? 'TENTATIVE' : 'CONFIRMED'}`,
      'TRANSP:OPAQUE',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

/** YYYYMMDD или YYYYMMDDTHHMMSS(Z) → YYYY-MM-DD. Время отбрасываем: нас интересуют ночи. */
function parseIcsDate(value) {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(value.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * Разбирает текст .ics и возвращает занятые периоды [{ uid, start, end, summary }].
 * Отменённые события пропускаются; без DTEND событие длится одну ночь.
 */
function parseCalendar(text) {
  if (typeof text !== 'string' || !/BEGIN:VCALENDAR/i.test(text)) {
    throw new Error('Это не файл календаря iCalendar (.ics)');
  }
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const events = [];
  let current = null;

  for (const line of lines) {
    if (/^BEGIN:VEVENT$/i.test(line)) { current = {}; continue; }
    if (/^END:VEVENT$/i.test(line)) {
      if (current && current.start && current.status !== 'CANCELLED') {
        const end = current.end && current.end > current.start ? current.end : addDays(current.start, 1);
        events.push({
          uid: current.uid || `${current.start}-${end}`,
          start: current.start,
          end,
          summary: current.summary || '',
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const name = line.slice(0, colon).split(';')[0].toUpperCase();
    const value = line.slice(colon + 1);
    if (name === 'DTSTART') current.start = parseIcsDate(value);
    else if (name === 'DTEND') current.end = parseIcsDate(value);
    else if (name === 'UID') current.uid = value.trim();
    else if (name === 'SUMMARY') current.summary = unescapeText(value).slice(0, 200);
    else if (name === 'STATUS') current.status = value.trim().toUpperCase();
  }
  return events;
}

module.exports = { buildCalendar, parseCalendar, foldLine, escapeText };
