-- Фото-акты заселения и выезда по чек-листу комнат
CREATE TABLE booking_acts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('checkin', 'checkout')),
  author_id  INTEGER NOT NULL REFERENCES users(id),
  comment    TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (booking_id, type)
);

CREATE TABLE act_photos (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  act_id    INTEGER NOT NULL REFERENCES booking_acts(id) ON DELETE CASCADE,
  room_name TEXT NOT NULL,                  -- снимок названия: чек-лист могут поменять позже
  file_name TEXT NOT NULL,
  note      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_act_photos_act ON act_photos(act_id);
