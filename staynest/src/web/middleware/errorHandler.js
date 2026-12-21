'use strict';
const { AppError } = require('../../errors');

function notFoundHandler(req, res, next) {
  next(new AppError(404, 'Страница не найдена'));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(logger) {
  return (err, req, res, next) => {
    const known = err instanceof AppError;
    const status = known ? err.status : 500;
    const message = known ? err.message : 'Внутренняя ошибка сервера';
    const details = known && err.details ? err.details : null;
    if (!known) logger.error(err);

    if (req.path.startsWith('/api') || req.path.endsWith('.ics')) {
      return res.status(status).json({ error: message, details });
    }
    // Ошибка после отправки формы: показываем сообщение и возвращаем назад
    if (req.method !== 'GET' && status < 500 && req.flash) {
      req.flash('error', message, details ? Object.values(details) : null);
      return res.redirect(303, safeBack(req));
    }
    res.status(status).render('error', { title: `Ошибка ${status}`, status, message, details });
  };
}

function safeBack(req) {
  const ref = req.get('Referer');
  try {
    const url = new URL(ref);
    if (url.host === req.get('host')) return url.pathname + url.search;
  } catch { /* нет или чужой Referer */ }
  return '/';
}

module.exports = { notFoundHandler, errorHandler, safeBack };
