'use strict';
const { validate } = require('../validation');
const { ValidationError, badRequest, forbidden, notFound, conflict } = require('../errors');

const MAX_ROOMS = 20;
// Чек-лист комнат по умолчанию (из лабораторной Trust & Stay); хозяин может его изменить
const DEFAULT_ROOM_CHECKLIST = Object.freeze(['Прихожая', 'Комната', 'Кухня', 'Санузел', 'Балкон']);

const LISTING_SCHEMA = {
  title: { type: 'string', label: 'Заголовок', min: 5, max: 120 },
  description: { type: 'string', label: 'Описание', min: 20, max: 5000 },
  city: { type: 'string', label: 'Город', min: 2, max: 80 },
  address: { type: 'string', label: 'Адрес', min: 5, max: 200 },
  price_per_night: { type: 'int', label: 'Цена за ночь', min: 1, max: 10_000_000 },
  max_guests: { type: 'int', label: 'Максимум гостей', min: 1, max: 50 },
  house_rules: { type: 'string', label: 'Правила дома', max: 3000, optional: true, default: '' },
  deposit_amount: { type: 'int', label: 'Залог', min: 0, max: 10_000_000, optional: true, default: 0 },
  rooms: { type: 'string', label: 'Комнаты для чек-листа', max: 2000 },
};

const SEARCH_SCHEMA = {
  city: { type: 'string', label: 'Город', max: 80, optional: true },
  priceMin: { type: 'int', label: 'Цена от', min: 0, optional: true },
  priceMax: { type: 'int', label: 'Цена до', min: 0, optional: true },
  guests: { type: 'int', label: 'Гостей', min: 1, max: 50, optional: true },
  startDate: { type: 'date', label: 'Заезд', optional: true },
  endDate: { type: 'date', label: 'Выезд', optional: true },
  page: { type: 'int', label: 'Страница', min: 1, optional: true, default: 1 },
};

function parseRooms(text) {
  const names = [...new Set(String(text).split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean))];
  if (names.length === 0) return { error: 'укажите хотя бы одну комнату (по одной на строку)' };
  if (names.length > MAX_ROOMS) return { error: `не больше ${MAX_ROOMS} комнат` };
  if (names.some((n) => n.length > 60)) return { error: 'название комнаты не длиннее 60 символов' };
  return { names };
}

function toIdList(value) {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  return list.map(Number).filter(Number.isInteger);
}

/**
 * @param deps.availability необязательный сервис доступности: даёт фильтр
 *   «свободно на даты» для поиска и проверку активных броней при удалении.
 */
function createListingService({ db, listingRepo, fileStorage, config, availability = null }) {
  function canEdit(user, listing) {
    return Boolean(user) && (user.role === 'moderator' || listing.host_id === user.id);
  }

  function getOrFail(id) {
    const listing = listingRepo.findById(id);
    if (!listing) throw notFound('Объявление не найдено');
    return listing;
  }

  // Проверяем поля и список комнат и возвращаем все ошибки разом
  function validateListing(input) {
    let data = null;
    let fieldErrors = {};
    try {
      data = validate(input, LISTING_SCHEMA);
    } catch (err) {
      if (!(err instanceof ValidationError)) throw err;
      fieldErrors = err.details;
    }
    const parsed = parseRooms((input && input.rooms) || '');
    if (parsed.error && !fieldErrors.rooms) fieldErrors.rooms = `Комнаты: ${parsed.error}`;
    if (Object.keys(fieldErrors).length > 0) throw new ValidationError(fieldErrors);
    return { data, rooms: parsed.names };
  }

  return {
    LISTING_SCHEMA,
    canEdit,

    create(user, input, photoFiles = []) {
      if (!user || user.role !== 'host') throw forbidden('Создавать объявления может только хозяин');
      try {
        const { data, rooms } = validateListing(input);
        if (photoFiles.length === 0) throw badRequest('Добавьте хотя бы одно фото квартиры');
        return db.transaction(() => {
          const id = listingRepo.create(user.id, data);
          listingRepo.addPhotos(id, photoFiles);
          listingRepo.replaceRooms(id, rooms);
          return id;
        })();
      } catch (err) {
        fileStorage.remove(photoFiles); // не оставляем «сирот» на диске
        throw err;
      }
    },

    update(user, id, input, newPhotoFiles = []) {
      try {
        const listing = getOrFail(id);
        if (!canEdit(user, listing)) throw forbidden('Редактировать может только владелец или модератор');
        const { data, rooms } = validateListing(input);
        const removeIds = toIdList(input.removePhotos);
        const currentCount = listingRepo.listPhotos(id).length;
        if (currentCount - removeIds.length + newPhotoFiles.length <= 0) {
          throw badRequest('У объявления должно остаться хотя бы одно фото');
        }
        const removedFiles = db.transaction(() => {
          listingRepo.update(id, data);
          listingRepo.replaceRooms(id, rooms);
          listingRepo.addPhotos(id, newPhotoFiles);
          return listingRepo.deletePhotos(id, removeIds);
        })();
        fileStorage.remove(removedFiles);
      } catch (err) {
        fileStorage.remove(newPhotoFiles);
        throw err;
      }
    },

    delete(user, id) {
      const listing = getOrFail(id);
      if (!canEdit(user, listing)) throw forbidden('Удалить может только владелец или модератор');
      if (availability && availability.hasOpenBookings(id)) {
        throw conflict('Нельзя удалить объявление, пока по нему есть незавершённые брони');
      }
      const files = listingRepo.listPhotos(id).map((p) => p.file_name);
      listingRepo.delete(id);
      fileStorage.remove(files);
    },

    get(id) {
      const listing = getOrFail(id);
      return { ...listing, photos: listingRepo.listPhotos(id), rooms: listingRepo.listRooms(id) };
    },

    search(query = {}) {
      const filters = validate(query, SEARCH_SCHEMA);
      if (filters.priceMin && filters.priceMax && filters.priceMin > filters.priceMax) {
        throw badRequest('«Цена от» не может быть больше «Цена до»');
      }
      if (Boolean(filters.startDate) !== Boolean(filters.endDate)) {
        throw badRequest('Для поиска по датам укажите и заезд, и выезд');
      }
      if (filters.startDate && filters.endDate <= filters.startDate) {
        throw badRequest('Дата выезда должна быть позже даты заезда');
      }
      const busyFilter = filters.startDate && availability
        ? availability.freeListingsFilter(filters.startDate, filters.endDate)
        : null;
      const limit = config.pageSize;
      const offset = (filters.page - 1) * limit;
      const { items, total } = listingRepo.search({ ...filters, busyFilter, limit, offset });
      return { items, total, page: filters.page, pages: Math.max(1, Math.ceil(total / limit)), filters };
    },

    listByHost(hostId) {
      return listingRepo.search({ hostId, limit: 1000, offset: 0 }).items;
    },
  };
}

module.exports = { createListingService, parseRooms, DEFAULT_ROOM_CHECKLIST };
