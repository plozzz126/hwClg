CREATE TABLE bookings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id      INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  guest_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date      TEXT NOT NULL,             -- дата заезда, YYYY-MM-DD
  end_date        TEXT NOT NULL,             -- дата выезда (не включается в бронь)
  guests_count    INTEGER NOT NULL CHECK (guests_count > 0),
  nights          INTEGER NOT NULL CHECK (nights > 0),
  total_price     INTEGER NOT NULL,
  deposit_amount  INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL CHECK (status IN
                    ('pending', 'held', 'active', 'checked_out', 'completed', 'cancelled', 'disputed')),
  hold_expires_at TEXT,                      -- до какого момента удерживаются даты в статусе pending
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  CHECK (end_date > start_date)
);
CREATE INDEX idx_bookings_listing_dates ON bookings(listing_id, start_date, end_date);
CREATE INDEX idx_bookings_guest ON bookings(guest_id);
CREATE INDEX idx_bookings_status ON bookings(status);

-- Журнал событий брони: каждая смена статуса и важное действие
CREATE TABLE booking_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id  INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,                 -- created, status, act, dispute, review
  from_status TEXT,
  to_status   TEXT,
  actor_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,  -- NULL = система (таймер)
  actor_role  TEXT NOT NULL,                 -- guest, host, moderator, system
  message     TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_booking_events_booking ON booking_events(booking_id, id);
