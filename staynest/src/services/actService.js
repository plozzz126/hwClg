'use strict';
// Фото-акты заселения и выезда. Акт = минимум одно фото каждой комнаты из
// чек-листа квартиры. Сохранение акта и смена статуса — одна транзакция.
const { badRequest, conflict } = require('../errors');
const stateMachine = require('./bookingStateMachine');

const ACT_TYPES = Object.freeze({
  checkin: { action: 'checkin', label: 'Акт заселения' },
  checkout: { action: 'checkout', label: 'Акт выезда' },
});
const MAX_NOTE = 500;

function createActService({ db, repos, clock, config, bookingService, fileStorage }) {
  const { acts: actRepo, listings: listingRepo } = repos;

  function typeOrFail(type) {
    if (!ACT_TYPES[type]) throw badRequest('Тип акта: checkin или checkout');
    return ACT_TYPES[type];
  }

  return {
    ACT_TYPES,

    /**
     * @param photos [{ roomId, fileName }] — загруженные фото
     * @param notes { [roomId]: 'заметка' }
     */
    submit(bookingId, user, type, { photos = [], notes = {}, comment = '' } = {}) {
      const fileNames = photos.map((p) => p.fileName);
      try {
        const meta = typeOrFail(type);
        const booking = bookingService.getOrFail(bookingId);
        // Сначала проверяем статус и роль (условие «есть акт» считаем выполненным),
        // чтобы не принимать фото там, где переход всё равно невозможен
        const requirement = stateMachine.TRANSITIONS[meta.action].requires;
        stateMachine.assertTransition(booking.status, meta.action, bookingService.roleOf(booking, user), { [requirement]: true });
        const rooms = listingRepo.listRooms(booking.listing_id);
        if (String(comment).length > 1000) throw badRequest('Комментарий не длиннее 1000 символов');

        if (photos.length < config.minActPhotos) {
          throw badRequest(`${meta.label}: нужно минимум ${config.minActPhotos} фото, загружено ${photos.length}`);
        }
        const missing = rooms.filter((room) => !photos.some((p) => p.roomId === room.id));
        if (missing.length > 0) {
          throw badRequest(`${meta.label}: нет фото комнат — ${missing.map((r) => r.name).join(', ')}`);
        }
        if (actRepo.exists(bookingId, type)) throw conflict(`${meta.label} уже составлен`);

        return db.transaction(() => {
          const createdAt = clock.now().toISOString();
          const actId = actRepo.create({ bookingId, type, authorId: user.id, comment: String(comment).trim(), createdAt });
          for (const room of rooms) {
            const note = String(notes[room.id] || '').trim().slice(0, MAX_NOTE);
            for (const p of photos.filter((ph) => ph.roomId === room.id)) {
              // время съёмки — серверное: браузерным часам доверять нельзя
              actRepo.addPhoto({ actId, roomName: room.name, fileName: p.fileName, note, takenAt: createdAt });
            }
          }
          // Переход проверит статус и роль; при ошибке откатится и акт
          return bookingService.transition(bookingId, meta.action, user);
        })();
      } catch (err) {
        fileStorage.remove(fileNames);
        throw err;
      }
    },

    getActs: (bookingId) => actRepo.findByBooking(bookingId),

    /** Сравнение «было / стало» по комнатам. */
    comparison(bookingId) {
      const acts = actRepo.findByBooking(bookingId);
      const roomNames = [];
      for (const act of [acts.checkin, acts.checkout]) {
        for (const p of act ? act.photos : []) if (!roomNames.includes(p.room_name)) roomNames.push(p.room_name);
      }
      const pick = (act, room) => (act ? act.photos.filter((p) => p.room_name === room) : []);
      return {
        acts,
        rooms: roomNames.map((room) => {
          const before = pick(acts.checkin, room);
          const after = pick(acts.checkout, room);
          // комната без пары подсвечивается на странице сравнения
          return { room, before, after, paired: before.length > 0 && after.length > 0 };
        }),
      };
    },
  };
}

module.exports = { createActService, ACT_TYPES };
