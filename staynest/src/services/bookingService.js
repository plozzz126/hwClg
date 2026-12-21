'use strict';
const { validate } = require('../validation');
const { badRequest, forbidden, notFound } = require('../errors');
const { diffDays, today, addMinutesIso, addDaysIso } = require('../utils/dates');
const stateMachine = require('./bookingStateMachine');

const CREATE_SCHEMA = {
  startDate: { type: 'date', label: 'Дата заезда' },
  endDate: { type: 'date', label: 'Дата выезда' },
  guests: { type: 'int', label: 'Количество гостей', min: 1, max: 50 },
};

const SYSTEM_ACTOR = Object.freeze({ id: null, role: 'system', system: true });

function createBookingService({ db, repos, clock, config, availability }) {
  const { bookings: bookingRepo, listings: listingRepo, acts: actRepo } = repos;

  const nowIso = () => clock.now().toISOString();
  const money = (n) => `${new Intl.NumberFormat('ru-RU').format(n)} ₽`;

  // Побочные эффекты переходов: какие поля брони меняются и что пишем в журнал.
  // Сами правила «можно / нельзя» живут только в машине состояний.
  const EFFECTS = {
    confirm: (b) => ({
      fields: { hold_expires_at: null, deposit_status: b.deposit_amount > 0 ? 'held' : 'none' },
      message: b.deposit_amount > 0
        ? `Хозяин подтвердил бронь. Оплата ${money(b.total_price)} и залог ${money(b.deposit_amount)} удержаны сервисом`
        : `Хозяин подтвердил бронь. Оплата ${money(b.total_price)} удержана сервисом`,
    }),
    cancel: (b) => ({
      fields: { hold_expires_at: null, deposit_status: 'none' },
      message: b.status === 'held' ? 'Бронь отменена, удержанные средства возвращены гостю' : 'Бронь отменена, даты освобождены',
    }),
    expire: () => ({
      fields: { hold_expires_at: null },
      message: `Хозяин не подтвердил бронь за ${config.holdMinutes} мин. — удержание дат снято автоматически`,
    }),
    checkin: () => ({ fields: {}, message: 'Гость заселился. Акт заселения сохранён' }),
    checkout: (b, now) => {
      const refundAt = addMinutesIso(now, config.depositRefundMinutes);
      const wait = config.depositRefundMinutes % 60 ? `${config.depositRefundMinutes} мин.` : `${config.depositRefundMinutes / 60} ч.`;
      return {
        fields: { deposit_refund_at: refundAt, review_deadline: addDaysIso(now, config.reviewWindowDays) },
        message: b.deposit_amount > 0
          ? `Гость выехал. Акт выезда сохранён. Залог вернётся автоматически через ${wait}, если хозяин не откроет спор`
          : 'Гость выехал. Акт выезда сохранён',
      };
    },
    release_deposit: (b, now, payload, actor) => ({
      fields: { deposit_status: b.deposit_amount > 0 ? 'refunded' : 'none', deposit_refund_at: null },
      message: b.deposit_amount === 0 ? 'Сделка завершена'
        : actor.system ? `Срок спора истёк — залог ${money(b.deposit_amount)} автоматически возвращён гостю`
          : `Хозяин вернул залог ${money(b.deposit_amount)} гостю`,
    }),
    open_dispute: (b, now, payload) => ({
      fields: { deposit_refund_at: null },
      message: `Хозяин открыл спор по залогу на ${money(payload.claimAmount)}: ${payload.reason}`,
    }),
    resolve: (b, now, payload) => {
      const withheld = payload.withheldAmount;
      const status = withheld === 0 ? 'refunded' : withheld >= b.deposit_amount ? 'withheld' : 'partially_withheld';
      return {
        fields: { deposit_status: status, deposit_withheld: withheld },
        message: `Модератор решил спор: хозяину ${money(withheld)}, гостю возвращено ${money(b.deposit_amount - withheld)}. ${payload.resolution}`,
      };
    },
  };

  // Эти переходы несут данные (причина, суммы) и выполняются только через свой сервис
  const PAYLOAD_REQUIRED = {
    open_dispute: ['reason', 'claimAmount'],
    resolve: ['withheldAmount', 'resolution'],
  };

  function getOrFail(id) {
    const booking = bookingRepo.findById(id);
    if (!booking) throw notFound('Бронь не найдена');
    return booking;
  }

  /** Роль пользователя относительно конкретной брони. */
  function roleOf(booking, user) {
    if (!user) throw forbidden('Нужно войти в аккаунт');
    if (user.system) return 'system';
    if (user.id === booking.guest_id) return 'guest';
    if (user.id === booking.host_id) return 'host';
    if (user.role === 'moderator') return 'moderator';
    throw forbidden('Эта бронь вам недоступна');
  }

  /**
   * Единственная точка смены статуса брони. Проверка, изменение и запись в
   * журнал выполняются в одной транзакции.
   */
  function transition(bookingId, action, actor, { payload = {}, note = '' } = {}) {
    return db.transaction(() => {
      const booking = getOrFail(bookingId);
      const role = roleOf(booking, actor);
      const facts = {
        checkinAct: actRepo.exists(bookingId, 'checkin'),
        checkoutAct: actRepo.exists(bookingId, 'checkout'),
      };
      const to = stateMachine.assertTransition(booking.status, action, role, facts);
      const missing = (PAYLOAD_REQUIRED[action] || []).filter((key) => payload[key] === undefined);
      if (missing.length) throw badRequest('Для этого действия заполните форму спора на странице брони');
      const now = clock.now();
      const effect = EFFECTS[action](booking, now, payload, actor);
      bookingRepo.update(bookingId, { ...effect.fields, status: to, updated_at: now.toISOString() });
      bookingRepo.addEvent({
        bookingId, type: 'status', fromStatus: booking.status, toStatus: to,
        actorId: actor.id ?? null, actorRole: role,
        message: note ? `${effect.message}. Комментарий: ${note}` : effect.message,
        createdAt: now.toISOString(),
      });
      return bookingRepo.findById(bookingId);
    })();
  }

  return {
    SYSTEM_ACTOR,
    roleOf,
    transition,
    getOrFail,

    create(user, listingId, input) {
      if (!user || user.role !== 'guest') throw forbidden('Бронировать могут только пользователи с ролью «гость»');
      const data = validate(input, CREATE_SCHEMA);
      const listing = listingRepo.findById(listingId);
      if (!listing) throw notFound('Объявление не найдено');

      if (data.startDate < today(clock)) throw badRequest('Дата заезда не может быть в прошлом');
      if (data.endDate <= data.startDate) throw badRequest('Дата выезда должна быть позже даты заезда');
      const nights = diffDays(data.startDate, data.endDate);
      if (nights > config.maxNights) throw badRequest(`Можно забронировать не больше ${config.maxNights} ночей`);
      if (data.guests > listing.max_guests) throw badRequest(`В этой квартире не больше ${listing.max_guests} гостей`);

      // Проверка пересечений и вставка в одной транзакции: better-sqlite3
      // выполняет её синхронно, поэтому две брони «одновременно» не пройдут.
      return db.transaction(() => {
        availability.assertAvailable(listingId, data.startDate, data.endDate);
        const now = clock.now();
        const holdUntil = addMinutesIso(now, config.holdMinutes);
        const id = bookingRepo.create({
          listing_id: listingId,
          guest_id: user.id,
          start_date: data.startDate,
          end_date: data.endDate,
          guests_count: data.guests,
          nights,
          total_price: nights * listing.price_per_night,
          deposit_amount: listing.deposit_amount,
          status: stateMachine.STATUS.PENDING,
          hold_expires_at: holdUntil,
          created_at: now.toISOString(),
        });
        bookingRepo.addEvent({
          bookingId: id, type: 'created', toStatus: 'pending', actorId: user.id, actorRole: 'guest',
          message: `Гость создал бронь на ${nights} ноч. Даты удержаны на ${config.holdMinutes} мин. до подтверждения хозяином`,
          createdAt: now.toISOString(),
        });
        return id;
      })();
    },

    /** Бронь вместе с ролью пользователя в ней. Чужие брони недоступны. */
    getForUser(bookingId, user) {
      const booking = getOrFail(bookingId);
      return { booking, role: roleOf(booking, user) };
    },

    listForUser(user) {
      if (user.role === 'host') return bookingRepo.listForHost(user.id);
      if (user.role === 'guest') return bookingRepo.listForGuest(user.id);
      return [];
    },

    listByStatus: (status) => bookingRepo.listByStatus(status),
    timeline: (bookingId) => bookingRepo.listEvents(bookingId),

    /** Таймер: снять просроченные удержания дат. */
    expireHolds() {
      const ids = bookingRepo.findExpiredHolds(nowIso());
      for (const id of ids) transition(id, 'expire', SYSTEM_ACTOR);
      return ids.length;
    },

    /** Таймер: вернуть залог, если хозяин не открыл спор вовремя. */
    autoReleaseDeposits() {
      const ids = bookingRepo.findDueDepositRefunds(nowIso());
      for (const id of ids) transition(id, 'release_deposit', SYSTEM_ACTOR);
      return ids.length;
    },
  };
}

module.exports = { createBookingService, SYSTEM_ACTOR };
