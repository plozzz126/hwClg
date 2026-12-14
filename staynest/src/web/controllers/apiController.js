'use strict';
// JSON API модуля «Безопасная сделка» (пути — как в лабораторной Trust & Stay).
// Ошибки отдаёт общий обработчик: { error, details } с кодом 400/403/404/409/422.
const { availableActions } = require('../../services/bookingStateMachine');
const { badRequest } = require('../../errors');
const { fileNames } = require('../middleware/upload');

function createApiController({ services }) {
  const { bookings, acts, disputes, reviews } = services;
  const id = (req) => Number(req.params.id);
  const body = (req) => req.body || {};

  return {
    createBooking(req, res) {
      const { listingId, ...input } = body(req);
      const bookingId = bookings.create(req.user, Number(listingId), input);
      res.status(201).json({ booking: bookings.getOrFail(bookingId) });
    },

    showBooking(req, res) {
      const { booking, role } = bookings.getForUser(id(req), req.user);
      res.json({ booking, role, actions: availableActions(booking.status, role).map((a) => a.action) });
    },

    events(req, res) {
      bookings.getForUser(id(req), req.user);
      res.json({ events: bookings.timeline(id(req)) });
    },

    /** POST /api/bookings/:id/actions/:action — любой переход через машину состояний. */
    action(req, res) {
      const booking = bookings.transition(id(req), req.params.action, req.user, {
        note: String(body(req).comment || body(req).note || '').slice(0, 500),
      });
      res.json({ booking });
    },

    /** POST /api/bookings/:id/inspections — multipart: type, room_<id>, note_<id>, comment. */
    createInspection(req, res) {
      const { type, comment = '' } = body(req);
      if (!['checkin', 'checkout'].includes(type)) throw badRequest('type: checkin или checkout');
      const photos = (req.files || []).map((f) => ({ roomId: Number(f.fieldname.replace('room_', '')), fileName: fileNames([f])[0] }));
      const notes = Object.fromEntries(Object.entries(body(req))
        .filter(([k]) => k.startsWith('note_')).map(([k, v]) => [Number(k.slice(5)), v]));
      const booking = acts.submit(id(req), req.user, type, { photos, notes, comment });
      res.status(201).json({ booking, inspection: acts.getActs(id(req))[type] });
    },

    compare(req, res) {
      bookings.getForUser(id(req), req.user);
      res.json(acts.comparison(id(req)));
    },

    openDispute(req, res) {
      const booking = disputes.open(id(req), req.user, body(req));
      res.status(201).json({ booking, dispute: disputes.findByBooking(booking.id) });
    },

    resolveDispute(req, res) {
      const booking = disputes.resolveById(id(req), req.user, body(req));
      res.json({ booking, dispute: disputes.findByBooking(booking.id) });
    },

    leaveReview(req, res) {
      const result = reviews.leave(id(req), req.user, body(req));
      res.status(201).json(result);
    },
  };
}

module.exports = { createApiController };
