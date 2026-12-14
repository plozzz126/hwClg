# Лабораторная работа 1. Модуль «Безопасная сделка и заселение» (Trust & Stay)

Проект: StayNest, сервис аренды квартир. Модуль сделан поверх MVP (роли, объявления, поиск).

Ветки модуля: `feature/safe-deal` (основная работа) и `feature/trust-and-stay-lab` (доведение до
спецификации лабораторной). Обе вливаются в `main` через pull request.

## Что сделано

| Задание | Где в коде |
|---|---|
| 1. Модель данных | `migrations/003_bookings.sql`, `004_acts.sql`, `005_deposit_reviews.sql`, `007_lab_trust_and_stay.sql` |
| 2. Машина состояний | `src/services/bookingStateMachine.js` (таблица `TRANSITIONS`), применение в `bookingService.transition()` |
| 3. API | `src/web/controllers/apiController.js`, маршруты `/api/...` в `src/web/routes.js` |
| 4. Фото-акты и «было / стало» | `src/services/actService.js`, `views/bookings/act.ejs`, `views/bookings/compare.ejs` |
| 5. Залог, спор, отзывы | `bookingService.autoReleaseDeposits()`, `scripts/releaseDeposits.js`, `disputeService.js`, `reviewService.js` |
| 6. Интерфейс | `views/bookings/show.ejs` (статус, кнопки из `TRANSITIONS`, таймлайн), `views/moderator/disputes.ejs` |
| Тесты | `tests/stateMachine.test.js` (5), `tests/booking.test.js` (8) — `npm test` |

## Запуск

```bash
npm install
cp .env.example .env
npm run seed -- --reset
DEPOSIT_REFUND_MINUTES=1 npm start     # короткий порог автовозврата для демо
npm test
```

Пользователи (пароль `password123`): гость `guest@demo.ru`, хозяин `host@demo.ru`, модератор `moder@demo.ru`.

## Демо-сценарий

Всё можно показать в браузере. Ниже те же шаги через API (`curl`, cookie после входа).

```bash
U=http://localhost:3000
for u in guest host moder; do curl -s -c $u -o /dev/null -d "email=$u@demo.ru&password=password123" $U/login; done
```

1. **Гость создаёт бронь, затем вторую на пересекающиеся даты и получает ошибку.**
   ```bash
   curl -b guest -H 'Content-Type: application/json' -d '{"listingId":1,"startDate":"2027-02-10","endDate":"2027-02-13","guests":2}' $U/api/bookings
   curl -b guest -H 'Content-Type: application/json' -d '{"listingId":1,"startDate":"2027-02-11","endDate":"2027-02-12","guests":1}' $U/api/bookings
   # 409 {"error":"Эти даты уже заняты: 2027-02-10 — 2027-02-13 (временное удержание)..."}
   ```
2. **Бронь переходит в `held` (оплата и залог заблокированы), затем попытка `checkin` без акта даёт ошибку.**
   ```bash
   curl -b host -X POST $U/api/bookings/3/actions/confirm
   curl -b guest -X POST $U/api/bookings/3/actions/checkin
   # 409 {"error":"Без акта заселения заселиться нельзя: ...","details":{"code":"REQUIREMENT_MISSING"}}
   ```
3. **Гость загружает акт заселения, заселяется, загружает акт выезда, выезжает.** Акт и переход
   выполняются в одной транзакции.
   ```bash
   curl -b guest -F type=checkin  -F room_1=@1.jpg -F room_2=@2.jpg -F room_3=@3.jpg $U/api/bookings/3/inspections
   curl -b guest -F type=checkout -F room_1=@1.jpg -F room_2=@2.jpg -F room_3=@3.jpg $U/api/bookings/3/inspections
   ```
4. **Хозяин открывает спор со ссылкой на фото выезда, модератор смотрит сравнение и удерживает часть залога.**
   ```bash
   curl -b host  -H 'Content-Type: application/json' -d '{"reason":"Пятно на диване","claimAmount":3000,"photoIds":[4]}' $U/api/bookings/3/disputes
   curl -b moder $U/api/bookings/3/compare
   curl -b moder -H 'Content-Type: application/json' -d '{"withheldAmount":2000,"resolution":"Пятно видно на фото выезда"}' $U/api/disputes/1/resolve
   ```
   Второй вариант: без спора залог возвращается сам. Это делает планировщик сервера или разовый
   запуск `DEPOSIT_REFUND_MINUTES=1 npm run release-deposits`.
5. **Обе стороны оставляют отзывы, публикуются только после второго.**
   ```bash
   curl -b guest -H 'Content-Type: application/json' -d '{"rating":4,"text":"Хорошая квартира"}' $U/api/bookings/3/reviews   # {"published":false}
   curl -b host  -H 'Content-Type: application/json' -d '{"rating":3,"text":"Гость оставил пятно"}' $U/api/bookings/3/reviews # {"published":true}
   ```
6. **Таймлайн:** `curl -b guest $U/api/bookings/3/events` или страница `/bookings/3`.

## Машина состояний

| Из статуса | Действие | В статус | Кто может | Условие |
|---|---|---|---|---|
| pending | `confirm` | held | хозяин | оплата и залог блокируются |
| pending, held | `cancel` | cancelled | гость, хозяин, модератор | |
| pending | `expire` | cancelled | система (таймер) | удержание дат истекло |
| held | `checkin` | active | гость | есть акт заселения |
| active | `checkout` | checked_out | гость | есть акт выезда |
| checked_out | `release_deposit` | completed | хозяин, система | |
| checked_out | `open_dispute` | disputed | хозяин | причина, сумма, фото |
| disputed | `resolve` | completed | модератор | сумма удержания |

## Отличия от методички и почему

| В методичке | В проекте | Причина |
|---|---|---|
| `hold` (pending → held) выполняет гость | `confirm` выполняет хозяин | По итоговым требованиям: «бронь удерживает даты → хозяин подтверждает». Пока хозяин не подтвердил, даты удержаны `HOLD_MINUTES` минут |
| Ошибка перехода всегда 409 | 403 для чужой роли, 409 для неверного статуса или отсутствующего акта, текст в `error` | Коды различают «нет прав» и «нельзя сейчас» |
| Роль из заголовка `X-User-Id` | Полноценный вход, cookie-сессия | Авторизация есть в MVP |
| Чек-лист комнат — константа | Константа `DEFAULT_ROOM_CHECKLIST` подставляется по умолчанию, хозяин может изменить список под свою квартиру | В студии нет балкона, в двушке две комнаты |
| Названия таблиц | `inspections` → `booking_acts`, `inspection_photos` → `act_photos`; `date_from/date_to` → `start_date/end_date`; `is_published` → `published_at` (время публикации) | Логика та же, поля переносятся один в один |
| Пересечение по статусу `NOT IN ('cancelled')` | Плюс не учитываются просроченные удержания, плюс ручные блокировки и внешние календари | Индивидуальный модуль «Календарь» |

Деньги, как и в методичке, не проводятся. «Удержание» и «возврат» — это поле `deposit_status`
и запись в журнал.

## Критерии приёмки

- [x] Статус брони меняется только через машину состояний (`UPDATE ... status` есть только в `bookingService.transition`), каждый переход записан в `booking_events`
- [x] Запрещённые переходы возвращают понятную ошибку, тесты проходят (`npm test`)
- [x] Пересечение дат блокируется (проверка и вставка в одной транзакции)
- [x] Акт заселения и выезда обязателен для `checkin` / `checkout` (фото каждой комнаты, минимум 3 фото)
- [x] Сравнение «было / стало» работает по комнатам, комнаты без пары подсвечиваются
- [x] Спор решается модератором, автовозврат залога срабатывает по таймеру
- [x] Отзывы публикуются только по правилу «слепых» отзывов (оба оставили или прошло 14 дней)

## Контрольные вопросы

**Почему статус нельзя менять прямым UPDATE из любого места кода?**
Правила переходов (из какого статуса, какая роль, нужен ли акт) записаны в одном месте. Если
менять статус где угодно, рано или поздно кто-то пропустит проверку, например, заселит без
акта или вернёт залог во время спора. Кроме того, такой переход не попадёт в журнал.

**Зачем журнал `booking_events`, если статус и так хранится в `bookings`?**
Поле статуса показывает только текущее состояние. Журнал показывает, кто, когда и из какого
статуса перевёл бронь. По нему строится таймлайн и разбираются споры: например, видно, что
залог вернула система по таймеру, а не хозяин вручную.

**Почему время фото берётся с сервера?**
Часы в браузере можно перевести, а время в EXIF подделать. Серверное время (`taken_at`)
доказывает, что фото выезда сделаны при выезде, а не заранее.

**Какую проблему решают «слепые» отзывы?**
Без них вторая сторона читает отзыв и пишет ответный в отместку, либо боится честно оценить,
ожидая плохой отзыв в ответ. Когда отзывы открываются одновременно, обе стороны пишут независимо.

**Что будет, если два запроса на одни даты придут одновременно?**
Без защиты оба могут пройти проверку пересечения до того, как кто-то из них запишет бронь, и
получится двойная бронь. В проекте проверка и вставка идут в одной транзакции SQLite.
better-sqlite3 выполняет её синхронно, а запись в SQLite блокирует базу, поэтому второй запрос
увидит первую бронь и получит 409. В PostgreSQL для этого используют `SELECT ... FOR UPDATE`,
уровень изоляции `SERIALIZABLE` или ограничение-исключение по диапазону дат
(`EXCLUDE USING gist`).
