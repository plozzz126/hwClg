-- Секретный токен ссылки на iCal-экспорт квартиры
ALTER TABLE listings ADD COLUMN ics_token TEXT;
UPDATE listings SET ics_token = lower(hex(randomblob(16))) WHERE ics_token IS NULL;
CREATE UNIQUE INDEX idx_listings_ics_token ON listings(ics_token);

-- Внешние календари (другие площадки), которые импортируются по расписанию
CREATE TABLE ics_feeds (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id     INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  url            TEXT NOT NULL,
  last_synced_at TEXT,
  last_status    TEXT NOT NULL DEFAULT 'never' CHECK (last_status IN ('never', 'ok', 'error')),
  last_error     TEXT,
  events_count   INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL,
  UNIQUE (listing_id, url)
);

-- Закрытые даты: ручная блокировка хозяином или импорт из внешнего календаря
CREATE TABLE calendar_blocks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id   INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  start_date   TEXT NOT NULL,
  end_date     TEXT NOT NULL,                 -- не включительно, как у броней
  source       TEXT NOT NULL CHECK (source IN ('manual', 'import')),
  feed_id      INTEGER REFERENCES ics_feeds(id) ON DELETE CASCADE,
  external_uid TEXT,
  note         TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL,
  CHECK (end_date > start_date),
  CHECK ((source = 'import') = (feed_id IS NOT NULL))
);
CREATE INDEX idx_calendar_blocks_listing ON calendar_blocks(listing_id, start_date, end_date);
