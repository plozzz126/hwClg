'use strict';
// Все настройки приложения в одном месте. Значения берутся из .env,
// в коде нет «магических чисел» — только ссылки на config.
require('dotenv').config({ quiet: true });

function num(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`Переменная окружения ${name} должна быть числом`);
  return value;
}

const env = process.env.NODE_ENV || 'development';
const port = num('PORT', 3000);
const sessionSecret = process.env.SESSION_SECRET || 'dev-only-secret';

if (env === 'production' && (sessionSecret === 'dev-only-secret' || sessionSecret === 'change-me')) {
  throw new Error('В production нужно задать SESSION_SECRET в .env');
}

module.exports = Object.freeze({
  env,
  port,
  baseUrl: (process.env.BASE_URL || `http://localhost:${port}`).replace(/\/$/, ''),
  sessionSecret,
  sessionMaxAgeDays: num('SESSION_MAX_AGE_DAYS', 7),
  dbPath: process.env.DB_PATH || 'data/app.db',
  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  maxPhotoMb: num('MAX_PHOTO_MB', 5),
  maxPhotosPerUpload: num('MAX_PHOTOS_PER_UPLOAD', 10),
  maxActPhotos: num('MAX_ACT_PHOTOS', 40),
  bcryptRounds: num('BCRYPT_ROUNDS', 10),
  pageSize: num('PAGE_SIZE', 12),

  // Бизнес-правила
  holdMinutes: num('HOLD_MINUTES', 30),
  // Автовозврат залога: DEPOSIT_REFUND_MINUTES (удобно для демо) важнее DEPOSIT_REFUND_HOURS
  depositRefundMinutes: num('DEPOSIT_REFUND_MINUTES', num('DEPOSIT_REFUND_HOURS', 48) * 60),
  minActPhotos: num('MIN_ACT_PHOTOS', 3),
  reviewWindowDays: num('REVIEW_WINDOW_DAYS', 14),
  maxNights: num('MAX_NIGHTS', 60),

  // Фоновые задачи
  schedulerTickSeconds: num('SCHEDULER_TICK_SECONDS', 30),
  icsImportIntervalMinutes: num('ICS_IMPORT_INTERVAL_MINUTES', 15),
  icsFetchTimeoutMs: num('ICS_FETCH_TIMEOUT_MS', 10000),
  calendarMonths: num('CALENDAR_MONTHS', 2),
  // демо-календарь «другой площадки» по адресу /demo/external.ics
  demoExternalCalendar: process.env.DEMO_EXTERNAL_CALENDAR !== 'false',
});
