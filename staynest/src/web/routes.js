'use strict';
const express = require('express');
const { requireAuth, requireRole } = require('./middleware/auth');
const { notFound } = require('../errors');
const { createAuthController } = require('./controllers/authController');
const { createListingController } = require('./controllers/listingController');

function createRouter(container, uploader) {
  const router = express.Router();
  const auth = createAuthController(container);
  const listings = createListingController(container);
  const host = requireRole('host');

  // Все :id в путях — положительные целые числа, иначе 404
  router.param('id', (req, res, next, value) => {
    if (!/^\d+$/.test(value)) return next(notFound());
    next();
  });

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

  return router;
}

module.exports = { createRouter };
