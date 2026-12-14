'use strict';
// Одноразовые сообщения между редиректами (хранятся в cookie-сессии).
function flash(req, res, next) {
  const pending = (req.session && req.session.flash) || [];
  if (req.session && req.session.flash) req.session.flash = undefined;
  res.locals.flash = pending;
  req.flash = (type, message, details) => {
    req.session.flash = [...(req.session.flash || []), { type, message, details: details || null }];
  };
  next();
}

module.exports = { flash };
