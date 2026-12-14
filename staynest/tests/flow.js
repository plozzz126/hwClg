'use strict';
// Вспомогательные шаги сквозного сценария для тестов
function rooms(app, bookingId) {
  const booking = app.repos.bookings.findById(bookingId);
  return app.repos.listings.listRooms(booking.listing_id);
}

/** По два фото на каждую комнату чек-листа. */
function photosFor(app, bookingId, tag, perRoom = 2) {
  return rooms(app, bookingId).flatMap((r) => Array.from({ length: perRoom },
    (_, i) => ({ roomId: r.id, fileName: `${tag}-${r.id}-${i}.jpg` })));
}

/** id фото из акта выезда — для ссылки в споре. */
function checkoutPhotoIds(app, bookingId) {
  return app.services.acts.getActs(bookingId).checkout.photos.map((p) => p.id);
}

function createScenario(app, { start = '2026-03-10', end = '2026-03-13' } = {}) {
  const host = app.createUser('host');
  const guest = app.createUser('guest');
  const moderator = app.createUser('moderator');
  const listingId = app.createListing(host);
  const bookingId = app.services.bookings.create(guest, listingId, { startDate: start, endDate: end, guests: 2 });
  const s = app.services;
  const steps = {
    confirm: () => s.bookings.transition(bookingId, 'confirm', host),
    checkIn: () => s.acts.submit(bookingId, guest, 'checkin', { photos: photosFor(app, bookingId, 'in') }),
    checkOut: () => s.acts.submit(bookingId, guest, 'checkout', { photos: photosFor(app, bookingId, 'out') }),
  };
  steps.toCheckedOut = () => { steps.confirm(); steps.checkIn(); return steps.checkOut(); };
  return { host, guest, moderator, listingId, bookingId, steps };
}

module.exports = { createScenario, photosFor, checkoutPhotoIds };
