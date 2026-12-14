'use strict';
const express = require('express');
const { requireAuth, requireRole } = require('./middleware/auth');
const { notFound } = require('../errors');
const { createAuthController } = require('./controllers/authController');
const { createListingController } = require('./controllers/listingController');
const { createBookingController } = require('./controllers/bookingController');
const { createCalendarController } = require('./controllers/calendarController');
const { createApiController } = require('./controllers/apiController');

function createRouter(container, uploader) {
  const router = express.Router();
  const auth = createAuthController(container);
  const listings = createListingController(container);
  const bookings = createBookingController(container);
  const calendar = createCalendarController(container);
  const api = createApiController(container);
  const host = requireRole('host');

  // Все :id в путях — положительные целые числа, иначе 404
  router.param('id', (req, res, next, value) => {
    if (!/^\d+$/.test(value)) return next(notFound());
    next();
  });

  router.get('/health', (req, res) => res.json({ status: 'ok' }));

  // Аутентификация
  router.get('/login', auth.showLogin);
  router.post('/login', auth.login);
  router.get('/register', auth.showRegister);
  router.post('/register', auth.register);
  router.post('/logout', auth.logout);

  // Объявления
  router.get('/', listings.index);
  router.get('/listings/new', host, listings.newForm);
  router.post('/listings', host, uploader.photos('photos'), listings.create);
  router.get('/listings/:id', listings.show);
  router.get('/listings/:id/edit', requireAuth, listings.editForm);
  router.post('/listings/:id/edit', requireAuth, uploader.photos('photos'), listings.update);
  router.post('/listings/:id/delete', requireAuth, listings.remove);
  router.get('/my/listings', host, listings.myListings);

  // Бронирование и безопасная сделка
  router.post('/listings/:id/bookings', requireRole('guest'), bookings.create);
  router.get('/my/bookings', requireAuth, bookings.list);
  router.get('/bookings/:id', requireAuth, bookings.show);
  router.post('/bookings/:id/actions/:action', requireAuth, bookings.action);
  router.get('/bookings/:id/acts/:type', requireAuth, bookings.actForm);
  router.post('/bookings/:id/acts/:type', requireAuth, uploader.actPhotos(), bookings.submitAct);
  router.get('/bookings/:id/compare', requireAuth, bookings.compare);
  router.post('/bookings/:id/dispute', requireAuth, bookings.openDispute);
  router.post('/bookings/:id/dispute/resolve', requireRole('moderator'), bookings.resolveDispute);
  router.post('/bookings/:id/reviews', requireAuth, bookings.leaveReview);
  router.get('/moderator/disputes', requireRole('moderator'), bookings.disputesList);

  // Календарь занятости и синхронизация
  router.get('/calendar/:id/:token.ics', calendar.exportIcs);
  router.post('/listings/:id/calendar/blocks', requireAuth, calendar.addBlock);
  router.post('/calendar/blocks/:id/delete', requireAuth, calendar.removeBlock);
  router.post('/listings/:id/calendar/feeds', requireAuth, calendar.addFeed);
  router.post('/calendar/feeds/:id/sync', requireAuth, calendar.syncFeed);
  router.post('/calendar/feeds/:id/delete', requireAuth, calendar.removeFeed);
  router.post('/listings/:id/calendar/token', requireAuth, calendar.regenerateToken);
  if (calendar.demoEnabled) router.get('/demo/external.ics', calendar.demoExternalIcs);

  // JSON API
  router.get('/api/listings/:id/availability', calendar.apiAvailability);
  router.post('/api/bookings', requireAuth, api.createBooking);
  router.get('/api/bookings/:id', requireAuth, api.showBooking);
  router.get('/api/bookings/:id/events', requireAuth, api.events);
  router.post('/api/bookings/:id/actions/:action', requireAuth, api.action);
  router.post('/api/bookings/:id/inspections', requireAuth, uploader.actPhotos(), api.createInspection);
  router.get('/api/bookings/:id/compare', requireAuth, api.compare);
  router.post('/api/bookings/:id/disputes', requireAuth, api.openDispute);
  router.post('/api/disputes/:id/resolve', requireRole('moderator'), api.resolveDispute);
  router.post('/api/bookings/:id/reviews', requireAuth, api.leaveReview);

  return router;
}

module.exports = { createRouter };
