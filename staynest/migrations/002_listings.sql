CREATE TABLE listings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  host_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  city            TEXT NOT NULL,
  address         TEXT NOT NULL,
  price_per_night INTEGER NOT NULL CHECK (price_per_night > 0),
  max_guests      INTEGER NOT NULL CHECK (max_guests > 0),
  house_rules     TEXT NOT NULL DEFAULT '',
  deposit_amount  INTEGER NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_listings_city ON listings(city COLLATE NOCASE);
CREATE INDEX idx_listings_host ON listings(host_id);

CREATE TABLE listing_photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  file_name  TEXT NOT NULL,
  position   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_listing_photos_listing ON listing_photos(listing_id);

-- Чек-лист комнат: по нему делаются фото-акты заселения и выезда
CREATE TABLE listing_rooms (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  position   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_listing_rooms_listing ON listing_rooms(listing_id);
