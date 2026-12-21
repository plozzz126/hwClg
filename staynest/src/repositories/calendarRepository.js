'use strict';

function createCalendarRepository(db) {
  return {
    addBlock({ listingId, startDate, endDate, source, feedId = null, externalUid = null, note = '', createdAt }) {
      return Number(db.prepare(`INSERT INTO calendar_blocks
        (listing_id, start_date, end_date, source, feed_id, external_uid, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(listingId, startDate, endDate, source, feedId, externalUid, note, createdAt).lastInsertRowid);
    },
    findBlock(id) {
      return db.prepare('SELECT * FROM calendar_blocks WHERE id = ?').get(id) || null;
    },
    deleteBlock(id) {
      db.prepare('DELETE FROM calendar_blocks WHERE id = ?').run(id);
    },
    listManualBlocks(listingId, fromDate) {
      return db.prepare(`SELECT * FROM calendar_blocks WHERE listing_id = ? AND source = 'manual'
        AND end_date > ? ORDER BY start_date`).all(listingId, fromDate);
    },
    listBlocksInRange(listingId, from, to) {
      return db.prepare(`SELECT b.*, f.name AS feed_name FROM calendar_blocks b
        LEFT JOIN ics_feeds f ON f.id = b.feed_id
        WHERE b.listing_id = ? AND b.start_date < ? AND ? < b.end_date ORDER BY b.start_date`).all(listingId, to, from);
    },
    findOverlappingBlocks(listingId, start, end) {
      return db.prepare(`SELECT b.*, f.name AS feed_name FROM calendar_blocks b
        LEFT JOIN ics_feeds f ON f.id = b.feed_id
        WHERE b.listing_id = ? AND b.start_date < ? AND ? < b.end_date`).all(listingId, end, start);
    },
    /** Полностью заменяет импортированные даты одного внешнего календаря. */
    replaceFeedBlocks(feed, events, createdAt) {
      db.prepare('DELETE FROM calendar_blocks WHERE feed_id = ?').run(feed.id);
      const insert = db.prepare(`INSERT INTO calendar_blocks
        (listing_id, start_date, end_date, source, feed_id, external_uid, note, created_at)
        VALUES (?, ?, ?, 'import', ?, ?, ?, ?)`);
      for (const e of events) insert.run(feed.listing_id, e.start, e.end, feed.id, e.uid, e.summary || '', createdAt);
    },

    createFeed({ listingId, name, url, createdAt }) {
      return Number(db.prepare('INSERT INTO ics_feeds (listing_id, name, url, created_at) VALUES (?, ?, ?, ?)')
        .run(listingId, name, url, createdAt).lastInsertRowid);
    },
    findFeed(id) {
      return db.prepare('SELECT * FROM ics_feeds WHERE id = ?').get(id) || null;
    },
    feedExists(listingId, url) {
      return Boolean(db.prepare('SELECT 1 FROM ics_feeds WHERE listing_id = ? AND url = ?').get(listingId, url));
    },
    listFeeds(listingId) {
      return db.prepare('SELECT * FROM ics_feeds WHERE listing_id = ? ORDER BY id').all(listingId);
    },
    listAllFeedIds() {
      return db.prepare('SELECT id FROM ics_feeds ORDER BY id').pluck().all();
    },
    deleteFeed(id) {
      db.prepare('DELETE FROM ics_feeds WHERE id = ?').run(id);
    },
    updateFeedStatus(id, { status, error = null, syncedAt, eventsCount = null }) {
      db.prepare(`UPDATE ics_feeds SET last_status = ?, last_error = ?, last_synced_at = ?,
        events_count = COALESCE(?, events_count) WHERE id = ?`).run(status, error, syncedAt, eventsCount, id);
    },
  };
}

module.exports = { createCalendarRepository };
