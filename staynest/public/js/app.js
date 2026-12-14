// Подтверждение опасных действий: <form data-confirm="Текст">
document.addEventListener('submit', (e) => {
  const msg = e.target.dataset && e.target.dataset.confirm;
  if (msg && !window.confirm(msg)) e.preventDefault();
});

// Обратный отсчёт до срока (удержание дат, автовозврат залога)
function tick() {
  document.querySelectorAll('[data-countdown]').forEach((el) => {
    const ms = new Date(el.dataset.countdown) - Date.now();
    if (ms <= 0) { el.textContent = '(срок истёк, обновите страницу)'; return; }
    const h = Math.floor(ms / 3.6e6);
    const m = Math.floor((ms % 3.6e6) / 6e4);
    const s = Math.floor((ms % 6e4) / 1000);
    el.textContent = `(осталось ${h ? `${h} ч ` : ''}${m} мин ${s} с)`;
  });
}
tick();
setInterval(tick, 1000);

// Подсчёт стоимости в форме брони
const bookingForm = document.getElementById('booking-form');
if (bookingForm) {
  const update = () => {
    const s = bookingForm.startDate.value;
    const e = bookingForm.endDate.value;
    const out = bookingForm.querySelector('[data-total]');
    const nights = s && e ? Math.round((new Date(e) - new Date(s)) / 864e5) : 0;
    out.textContent = nights > 0
      ? `${nights} ноч. × ${Number(bookingForm.dataset.price).toLocaleString('ru-RU')} ₽ = ${(nights * bookingForm.dataset.price).toLocaleString('ru-RU')} ₽`
      : '';
  };
  bookingForm.addEventListener('input', update);
  update();
}

// Выбор дат в календаре: первый клик — заезд, второй — выезд
const calendarEl = document.querySelector('[data-calendar]');
if (calendarEl && bookingForm) {
  let start = null;
  const days = [...calendarEl.querySelectorAll('.day[data-date]')];
  const paint = (s, e) => days.forEach((d) => {
    const date = d.dataset.date;
    d.classList.toggle('day--selected', date === s || date === e);
    d.classList.toggle('day--in-range', Boolean(s && e && date > s && date < e));
  });
  calendarEl.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.day[data-date]');
    if (!btn || btn.dataset.state === 'past') return;
    const date = btn.dataset.date;
    if (!start || date <= start) {
      if (btn.dataset.state !== 'free') return; // заехать в занятый день нельзя
      start = date;
      bookingForm.startDate.value = date;
      bookingForm.endDate.value = '';
      paint(start, null);
    } else {
      // в диапазоне не должно быть занятых ночей (день выезда может быть занят)
      const blocked = days.some((d) => d.dataset.date >= start && d.dataset.date < date && d.dataset.state !== 'free');
      if (blocked) { alert('В выбранном периоде есть занятые даты'); return; }
      bookingForm.endDate.value = date;
      paint(start, date);
      start = null;
      bookingForm.dispatchEvent(new Event('input'));
      document.getElementById('book').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}
