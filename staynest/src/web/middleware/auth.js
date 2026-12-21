'use strict';
const { unauthorized, forbidden } = require('../../errors');

function loadUser(userRepo) {
  return (req, res, next) => {
    const userId = req.session && req.session.userId;
    req.user = userId ? userRepo.findById(userId) : null;
    if (userId && !req.user) req.session = null; // пользователь удалён
    res.locals.currentUser = req.user;
    next();
  };
}

function requireAuth(req, res, next) {
  if (!req.user) {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    }
    return next(unauthorized());
  }
  next();
}

const ROLE_NAMES = { guest: 'гость', host: 'хозяин', moderator: 'модератор' };

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return requireAuth(req, res, next);
    if (!roles.includes(req.user.role)) {
      return next(forbidden(`Доступно только для ролей: ${roles.map((r) => ROLE_NAMES[r]).join(', ')}`));
    }
    next();
  };
}

module.exports = { loadUser, requireAuth, requireRole, ROLE_NAMES };
