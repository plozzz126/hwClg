'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sm = require('../src/services/bookingStateMachine');

test('машина состояний: полный путь брони до завершения', () => {
  let status = 'pending';
  status = sm.assertTransition(status, 'confirm', 'host');
  assert.equal(status, 'held');
  status = sm.assertTransition(status, 'check_in', 'guest', { checkinAct: true });
  assert.equal(status, 'active');
  status = sm.assertTransition(status, 'check_out', 'guest', { checkoutAct: true });
  assert.equal(status, 'checked_out');
  assert.equal(sm.assertTransition(status, 'release_deposit', 'system'), 'completed');
  assert.equal(sm.assertTransition(status, 'open_dispute', 'host'), 'disputed');
  assert.equal(sm.assertTransition('disputed', 'resolve_dispute', 'moderator'), 'completed');
});

test('машина состояний: чужая роль → 403 с понятным сообщением', () => {
  assert.throws(() => sm.assertTransition('pending', 'confirm', 'guest'), (err) => {
    assert.equal(err.status, 403);
    assert.equal(err.code, 'ROLE_NOT_ALLOWED');
    assert.match(err.message, /может выполнить только: хозяин/);
    return true;
  });
  assert.throws(() => sm.assertTransition('disputed', 'resolve_dispute', 'host'), { status: 403 });
});

test('машина состояний: неверный статус → 409, из финальных статусов выхода нет', () => {
  assert.throws(() => sm.assertTransition('pending', 'check_in', 'guest', { checkinAct: true }), {
    status: 409, code: 'WRONG_STATUS',
  });
  for (const status of sm.FINAL_STATUSES) {
    for (const [action, t] of Object.entries(sm.TRANSITIONS)) {
      for (const role of t.roles) assert.equal(sm.canTransition(status, action, role, { checkinAct: true, checkoutAct: true }), false);
    }
  }
});

test('машина состояний: без акта заселиться и выехать нельзя', () => {
  assert.throws(() => sm.assertTransition('held', 'check_in', 'guest', {}), { code: 'REQUIREMENT_MISSING' });
  assert.throws(() => sm.assertTransition('active', 'check_out', 'guest', { checkoutAct: false }), /акта выезда/);
});

test('машина состояний: неизвестное действие и список доступных кнопок', () => {
  assert.throws(() => sm.assertTransition('pending', 'teleport', 'guest'), { status: 400 });
  assert.deepEqual(sm.availableActions('pending', 'host').map((a) => a.action), ['confirm', 'cancel']);
  assert.deepEqual(sm.availableActions('pending', 'guest').map((a) => a.action), ['cancel']);
  assert.deepEqual(sm.availableActions('checked_out', 'guest'), []);
});
