'use strict';
// Даты бронирования хранятся строками YYYY-MM-DD (UTC). Дата выезда не входит
// в бронь: [start, end). Такие строки корректно сравниваются как строки.
const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDateString(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

const toDate = (str) => new Date(`${str}T00:00:00Z`);
const toDateString = (date) => date.toISOString().slice(0, 10);
const addDays = (str, days) => toDateString(new Date(toDate(str).getTime() + days * DAY_MS));
const diffDays = (from, to) => Math.round((toDate(to) - toDate(from)) / DAY_MS);
const today = (clock) => toDateString(clock.now());
const addMinutesIso = (date, minutes) => new Date(date.getTime() + minutes * 60_000).toISOString();
const addHoursIso = (date, hours) => addMinutesIso(date, hours * 60);
const addDaysIso = (date, days) => addMinutesIso(date, days * 24 * 60);

/** Пересекаются ли полуинтервалы [aStart, aEnd) и [bStart, bEnd). */
function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

module.exports = {
  isDateString, toDate, toDateString, addDays, diffDays, today,
  addMinutesIso, addHoursIso, addDaysIso, rangesOverlap,
};
