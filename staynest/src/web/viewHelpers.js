'use strict';
const { ROLE_NAMES } = require('./middleware/auth');

const money = new Intl.NumberFormat('ru-RU');
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа',
  'сентября', 'октября', 'ноября', 'декабря'];

module.exports = {
  formatMoney: (n) => `${money.format(n || 0)} ₽`,
  formatDate: (str) => {
    if (!str) return '';
    const [y, m, d] = str.slice(0, 10).split('-').map(Number);
    return `${d} ${MONTHS[m - 1]} ${y}`;
  },
  formatDateTime: (iso) => {
    if (!iso) return '';
    return new Date(iso).toLocaleString('ru-RU', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
      timeZone: process.env.TZ || 'Europe/Moscow',
    });
  },
  roleName: (role) => ROLE_NAMES[role] || role,
  plural: (n, one, few, many) => {
    const n10 = n % 10; const n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return one;
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
    return many;
  },
};
