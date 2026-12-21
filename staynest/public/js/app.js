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
