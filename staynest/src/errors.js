'use strict';
// Ошибки предметной области. Контроллеры не решают, какой HTTP-код вернуть, —
// это знает сама ошибка, а общий обработчик превращает её в ответ.
class AppError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.details = details;
  }
}

class ValidationError extends AppError {
  constructor(fieldErrors) {
    super(422, 'Проверьте введённые данные', fieldErrors);
    this.name = 'ValidationError';
  }
}

module.exports = {
  AppError,
  ValidationError,
  badRequest: (msg, details) => new AppError(400, msg, details),
  unauthorized: (msg = 'Нужно войти в аккаунт') => new AppError(401, msg),
  forbidden: (msg = 'Недостаточно прав') => new AppError(403, msg),
  notFound: (msg = 'Не найдено') => new AppError(404, msg),
  conflict: (msg, details) => new AppError(409, msg, details),
};
