'use strict';
const { availableActions, STATUS_LABELS, ROLE_LABELS, TRANSITIONS } = require('../../services/bookingStateMachine');
const { badRequest } = require('../../errors');
const { fileNames } = require('../middleware/upload');

// Действия, которые выполняются обычной кнопкой (остальные — через свои формы)
const BUTTON_ACTIONS = new Set(['confirm', 'cancel', 'release_deposit']);

function createBookingController({ services }) {
  const { bookings, acts, disputes, reviews } = services;
  const id = (req) => Number(req.params.id);

  return {
    create(req, res) {
      const bookingId = bookings.create(req.user, Number(req.params.id), req.body);
      req.flash('success', 'Бронь создана, даты удержаны. Ждём подтверждения хозяина.');
      res.redirect(303, `/bookings/${bookingId}`);
    },

    list(req, res) {
      res.render('bookings/index', { title: 'Брони', items: bookings.listForUser(req.user), STATUS_LABELS });
    },

    show(req, res) {
      const { booking, role } = bookings.getForUser(id(req), req.user);
      res.render('bookings/show', {
        title: `Бронь №${booking.id}`,
        booking,
        role,
        actions: availableActions(booking.status, role),
        BUTTON_ACTIONS,
        STATUS_LABELS,
        ROLE_LABELS,
        timeline: bookings.timeline(booking.id),
        acts: acts.getActs(booking.id),
        dispute: disputes.findByBooking(booking.id),
        reviews: reviews.forBooking(booking, req.user),
        reviewCheck: reviews.canReview(booking, req.user),
      });
    },

    action(req, res) {
      const { action } = req.params;
      if (!BUTTON_ACTIONS.has(action)) throw badRequest('Это действие выполняется через отдельную форму');
      bookings.transition(id(req), action, req.user, { note: String(req.body.note || '').slice(0, 500) });
      req.flash('success', `Готово: ${TRANSITIONS[action].label.toLowerCase()}`);
      res.redirect(303, `/bookings/${id(req)}`);
    },

    actForm(req, res) {
      const { booking } = bookings.getForUser(id(req), req.user);
      const meta = acts.ACT_TYPES[req.params.type];
      if (!meta) throw badRequest('Неизвестный тип акта');
      const listing = services.listings.get(booking.listing_id);
      res.render('bookings/act', { title: meta.label, booking, type: req.params.type, meta, rooms: listing.rooms });
    },

    submitAct(req, res) {
      const photos = (req.files || []).map((f) => ({
        roomId: Number(f.fieldname.replace('room_', '')),
        fileName: fileNames([f])[0],
      }));
      const notes = {};
      for (const [key, value] of Object.entries(req.body)) {
        if (key.startsWith('note_')) notes[Number(key.slice(5))] = value;
      }
      acts.submit(id(req), req.user, req.params.type, { photos, notes, comment: req.body.comment || '' });
      req.flash('success', req.params.type === 'checkin' ? 'Акт заселения сохранён, приятного отдыха!' : 'Акт выезда сохранён');
      res.redirect(303, `/bookings/${id(req)}`);
    },

    compare(req, res) {
      const { booking } = bookings.getForUser(id(req), req.user);
      res.render('bookings/compare', { title: 'Было / стало', booking, ...acts.comparison(booking.id) });
    },

    openDispute(req, res) {
      disputes.open(id(req), req.user, req.body);
      req.flash('success', 'Спор открыт. Модератор рассмотрит его и примет решение по залогу.');
      res.redirect(303, `/bookings/${id(req)}`);
    },

    resolveDispute(req, res) {
      disputes.resolve(id(req), req.user, req.body);
      req.flash('success', 'Спор решён');
      res.redirect(303, `/bookings/${id(req)}`);
    },

    leaveReview(req, res) {
      const { published } = reviews.leave(id(req), req.user, req.body);
      req.flash('success', published ? 'Отзыв опубликован вместе с отзывом второй стороны'
        : 'Отзыв сохранён. Он появится, когда вторая сторона тоже оставит отзыв или истечёт срок.');
      res.redirect(303, `/bookings/${id(req)}`);
    },

    disputesList(req, res) {
      res.render('moderator/disputes', { title: 'Открытые споры', items: disputes.listOpen() });
    },

    // ---- JSON API ----
    apiShow(req, res) {
      const { booking, role } = bookings.getForUser(id(req), req.user);
      res.json({ booking, role, actions: availableActions(booking.status, role).map((a) => a.action) });
    },

    apiEvents(req, res) {
      bookings.getForUser(id(req), req.user);
      res.json({ events: bookings.timeline(id(req)) });
    },

    apiTransition(req, res) {
      const action = String((req.body && req.body.action) || '');
      const booking = bookings.transition(id(req), action, req.user, { note: String(req.body.note || '').slice(0, 500) });
      res.json({ booking });
    },
  };
}

module.exports = { createBookingController };
