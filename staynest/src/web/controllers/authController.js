'use strict';
const { AppError } = require('../../errors');

// Безопасный редирект после входа: только относительные пути внутри сайта
const safeNext = (value) => (typeof value === 'string' && /^\/(?!\/)/.test(value) ? value : '/');

function createAuthController({ services }) {
  const renderForm = (res, view, values, err) => res.status(err ? err.status : 200).render(view, {
    title: view === 'auth/login' ? 'Вход' : 'Регистрация',
    values,
    error: err ? err.message : null,
    errors: err && err.details ? err.details : {},
  });

  return {
    showLogin: (req, res) => renderForm(res, 'auth/login', { next: req.query.next || '' }),

    async login(req, res) {
      try {
        const user = await services.auth.login(req.body);
        req.session.userId = user.id;
        req.flash('success', `Добро пожаловать, ${user.name}!`);
        res.redirect(303, safeNext(req.body.next));
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        renderForm(res, 'auth/login', { email: req.body.email, next: req.body.next }, err);
      }
    },

    showRegister: (req, res) => renderForm(res, 'auth/register', { role: req.query.role || 'guest' }),

    async register(req, res) {
      try {
        const user = await services.auth.register(req.body);
        req.session.userId = user.id;
        req.flash('success', 'Аккаунт создан');
        res.redirect(303, user.role === 'host' ? '/my/listings' : '/');
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        const { password, ...values } = req.body; // пароль обратно в форму не отдаём
        renderForm(res, 'auth/register', values, err);
      }
    },

    logout(req, res) {
      req.session = null;
      res.redirect(303, '/');
    },
  };
}

module.exports = { createAuthController };
