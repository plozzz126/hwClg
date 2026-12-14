'use strict';
const path = require('node:path');
const express = require('express');
const cookieSession = require('cookie-session');
const { loadUser } = require('./web/middleware/auth');
const { flash } = require('./web/middleware/flash');
const { createUploader } = require('./web/middleware/upload');
const { notFoundHandler, errorHandler } = require('./web/middleware/errorHandler');
const { createRouter } = require('./web/routes');
const viewHelpers = require('./web/viewHelpers');

function createApp(container, { logger = console } = {}) {
  const { config } = container;
  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.set('trust proxy', 1); // за nginx
  app.disable('x-powered-by');
  Object.assign(app.locals, viewHelpers, { baseUrl: config.baseUrl });

  app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: '1d' }));
  app.use('/uploads', express.static(path.resolve(config.uploadDir), { maxAge: '7d' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieSession({
    name: 'sid',
    keys: [config.sessionSecret],
    maxAge: config.sessionMaxAgeDays * 24 * 3600 * 1000,
    httpOnly: true,
    sameSite: 'lax',
    secure: config.baseUrl.startsWith('https://'),
  }));
  app.use(flash);
  app.use(loadUser(container.repos.users));
  app.use((req, res, next) => { res.locals.path = req.path; next(); });

  app.use(createRouter(container, createUploader(config)));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}

module.exports = { createApp };
