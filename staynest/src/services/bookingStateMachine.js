'use strict';
// Машина состояний брони. Чистый модуль без БД: таблица переходов + проверка.
// Любая смена статуса в системе проходит через assertTransition().
//
//  pending ──confirm──▶ held ──check_in──▶ active ──check_out──▶ checked_out ──release_deposit──▶ completed
//     │  └─expire (таймер)   │                                       │
//     └──cancel──▶ cancelled ◀─cancel                                └─open_dispute──▶ disputed ──resolve_dispute──▶ completed
const { AppError } = require('../errors');

const STATUS = Object.freeze({
  PENDING: 'pending',
  HELD: 'held',
  ACTIVE: 'active',
  CHECKED_OUT: 'checked_out',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  DISPUTED: 'disputed',
});

const STATUS_LABELS = Object.freeze({
  pending: 'Ожидает подтверждения',
  held: 'Подтверждена',
  active: 'Гость проживает',
  checked_out: 'Гость выехал',
  completed: 'Завершена',
  cancelled: 'Отменена',
  disputed: 'Спор по залогу',
});

const ROLE_LABELS = Object.freeze({
  guest: 'гость', host: 'хозяин', moderator: 'модератор', system: 'система',
});

const TRANSITIONS = Object.freeze({
  confirm: { from: ['pending'], to: 'held', roles: ['host'], label: 'Подтвердить бронь' },
  cancel: { from: ['pending', 'held'], to: 'cancelled', roles: ['guest', 'host', 'moderator'], label: 'Отменить бронь' },
  expire: { from: ['pending'], to: 'cancelled', roles: ['system'], label: 'Снять удержание по таймеру' },
  check_in: { from: ['held'], to: 'active', roles: ['guest'], requires: 'checkinAct', label: 'Заселиться' },
  check_out: { from: ['active'], to: 'checked_out', roles: ['guest'], requires: 'checkoutAct', label: 'Выехать' },
  release_deposit: { from: ['checked_out'], to: 'completed', roles: ['host', 'system'], label: 'Вернуть залог' },
  open_dispute: { from: ['checked_out'], to: 'disputed', roles: ['host'], label: 'Открыть спор' },
  resolve_dispute: { from: ['disputed'], to: 'completed', roles: ['moderator'], label: 'Решить спор' },
});

const REQUIREMENT_MESSAGES = Object.freeze({
  checkinAct: 'Без акта заселения заселиться нельзя: сфотографируйте все комнаты по чек-листу',
  checkoutAct: 'Без акта выезда выехать нельзя: сфотографируйте все комнаты по чек-листу',
});

const FINAL_STATUSES = Object.freeze(['completed', 'cancelled']);

class TransitionError extends AppError {
  constructor(status, message, code) {
    super(status, message, { code });
    this.name = 'TransitionError';
    this.code = code;
  }
}

const listRoles = (roles) => roles.map((r) => ROLE_LABELS[r]).join(', ');
const listStatuses = (statuses) => statuses.map((s) => `«${STATUS_LABELS[s]}»`).join(', ');

/**
 * Проверяет, можно ли выполнить действие. Возвращает новый статус или
 * бросает TransitionError с понятным сообщением.
 * @param {string} status текущий статус брони
 * @param {string} action действие (ключ TRANSITIONS)
 * @param {string} role роль того, кто действует, относительно этой брони
 * @param {object} facts выполненные условия, например { checkinAct: true }
 */
function assertTransition(status, action, role, facts = {}) {
  const t = TRANSITIONS[action];
  if (!t) throw new TransitionError(400, `Неизвестное действие «${action}»`, 'UNKNOWN_ACTION');
  if (!t.roles.includes(role)) {
    throw new TransitionError(403,
      `Действие «${t.label}» может выполнить только: ${listRoles(t.roles)}. Ваша роль в брони: ${ROLE_LABELS[role] || role}`,
      'ROLE_NOT_ALLOWED');
  }
  if (!t.from.includes(status)) {
    throw new TransitionError(409,
      `Нельзя выполнить «${t.label}», когда бронь в статусе «${STATUS_LABELS[status]}». Это возможно только в статусе: ${listStatuses(t.from)}`,
      'WRONG_STATUS');
  }
  if (t.requires && !facts[t.requires]) {
    throw new TransitionError(409, REQUIREMENT_MESSAGES[t.requires], 'REQUIREMENT_MISSING');
  }
  return t.to;
}

function canTransition(status, action, role, facts) {
  try {
    assertTransition(status, action, role, facts);
    return true;
  } catch (err) {
    if (err instanceof TransitionError) return false;
    throw err;
  }
}

/** Действия, которые роль в принципе может сделать из текущего статуса (для кнопок в интерфейсе). */
function availableActions(status, role) {
  return Object.entries(TRANSITIONS)
    .filter(([, t]) => t.from.includes(status) && t.roles.includes(role))
    .map(([action, t]) => ({ action, label: t.label, requires: t.requires || null }));
}

module.exports = {
  STATUS, STATUS_LABELS, ROLE_LABELS, TRANSITIONS, FINAL_STATUSES,
  TransitionError, assertTransition, canTransition, availableActions,
};
