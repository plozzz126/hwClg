'use strict';
const { AppError, ValidationError } = require('../../errors');
const { fileNames } = require('../middleware/upload');
const { DEFAULT_ROOM_CHECKLIST } = require('../../services/listingService');

function createListingController({ services, config }) {
  const { listings } = services;

  function renderForm(res, { listing = null, values, err }) {
    res.status(err ? err.status : 200).render('listings/form', {
      title: listing ? 'Редактирование объявления' : 'Новое объявление',
      listing,
      values,
      error: err ? err.message : null,
      errors: err instanceof ValidationError ? err.details : {},
      maxPhotos: config.maxPhotosPerUpload,
    });
  }

  return {
    index(req, res) {
      let result;
      let searchError = null;
      try {
        result = listings.search(req.query);
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        searchError = err.details ? Object.values(err.details).join('; ') : err.message;
        result = listings.search({});
      }
      res.render('home', { title: 'Аренда квартир посуточно', ...result, query: req.query, searchError });
    },

    show(req, res) {
      const listing = listings.get(Number(req.params.id));
      const canEdit = listings.canEdit(req.user, listing);
      const { calendar } = services;
      res.render('listings/show', {
        title: listing.title,
        listing,
        canEdit,
        query: req.query,
        reviews: services.reviews.listingReviews(listing.id),
        calendar: calendar.months(listing.id, req.query.month),
        STATE_LABELS: calendar.STATE_LABELS,
        manage: canEdit ? {
          links: calendar.exportLinks(listing),
          blocks: calendar.listManualBlocks(listing.id),
          feeds: calendar.listFeeds(listing.id),
          demoFeedUrl: config.demoExternalCalendar ? `${config.baseUrl}/demo/external.ics` : null,
        } : null,
      });
    },

    newForm(req, res) {
      renderForm(res, { values: { rooms: DEFAULT_ROOM_CHECKLIST.join('\n') } });
    },

    create(req, res) {
      try {
        const id = listings.create(req.user, req.body, fileNames(req.files));
        req.flash('success', 'Объявление опубликовано');
        res.redirect(303, `/listings/${id}`);
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        renderForm(res, { values: req.body, err });
      }
    },

    editForm(req, res) {
      const listing = listings.get(Number(req.params.id));
      if (!listings.canEdit(req.user, listing)) throw new AppError(403, 'Редактировать может только владелец');
      renderForm(res, { listing, values: { ...listing, rooms: listing.rooms.map((r) => r.name).join('\n') } });
    },

    update(req, res) {
      const id = Number(req.params.id);
      try {
        listings.update(req.user, id, req.body, fileNames(req.files));
        req.flash('success', 'Изменения сохранены');
        res.redirect(303, `/listings/${id}`);
      } catch (err) {
        if (!(err instanceof ValidationError)) throw err;
        renderForm(res, { listing: listings.get(id), values: req.body, err });
      }
    },

    remove(req, res) {
      listings.delete(req.user, Number(req.params.id));
      req.flash('success', 'Объявление удалено');
      res.redirect(303, req.user.role === 'moderator' ? '/' : '/my/listings');
    },

    myListings(req, res) {
      res.render('listings/mine', { title: 'Мои объявления', items: listings.listByHost(req.user.id) });
    },
  };
}

module.exports = { createListingController };
