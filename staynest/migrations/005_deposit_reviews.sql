ALTER TABLE bookings ADD COLUMN deposit_status TEXT NOT NULL DEFAULT 'none'
  CHECK (deposit_status IN ('none', 'held', 'refunded', 'partially_withheld', 'withheld'));
ALTER TABLE bookings ADD COLUMN deposit_withheld INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN deposit_refund_at TEXT;   -- когда сработает автоматический возврат
ALTER TABLE bookings ADD COLUMN review_deadline TEXT;     -- до какого момента можно оставить отзыв

CREATE TABLE disputes (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id      INTEGER NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  opened_by       INTEGER NOT NULL REFERENCES users(id),
  reason          TEXT NOT NULL,
  claim_amount    INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolution      TEXT,
  withheld_amount INTEGER,
  resolved_by     INTEGER REFERENCES users(id),
  created_at      TEXT NOT NULL,
  resolved_at     TEXT
);

-- «Слепые» отзывы: published_at заполняется, когда обе стороны написали отзыв или истёк срок
CREATE TABLE reviews (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id     INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  author_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_role    TEXT NOT NULL CHECK (author_role IN ('guest', 'host')),
  rating         INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text           TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  published_at   TEXT,
  UNIQUE (booking_id, author_id)
);
CREATE INDEX idx_reviews_booking ON reviews(booking_id);
