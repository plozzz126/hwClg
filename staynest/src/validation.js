'use strict';
const { ValidationError } = require('./errors');
const { isDateString } = require('./utils/dates');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Проверяет объект по простой схеме и возвращает очищенные значения.
 * Схема: { поле: { type, label, optional, min, max, values, default } }
 * Типы: string, int, email, date, enum, url.
 * Ошибки собираются по всем полям сразу и выбрасываются одной ValidationError.
 */
function validate(input, schema) {
  const errors = {};
  const value = {};
  const data = input || {};

  for (const [key, spec] of Object.entries(schema)) {
    let raw = data[key];
    if (typeof raw === 'string') raw = raw.trim();

    if (raw === undefined || raw === null || raw === '') {
      if (spec.optional) value[key] = spec.default ?? null;
      else errors[key] = `${spec.label}: обязательное поле`;
      continue;
    }

    const error = checkOne(raw, spec);
    if (error) errors[key] = `${spec.label}: ${error}`;
    else value[key] = spec.type === 'int' ? Number(raw) : spec.type === 'email' ? raw.toLowerCase() : raw;
  }

  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
  return value;
}

function checkOne(raw, spec) {
  switch (spec.type) {
    case 'string': {
      if (typeof raw !== 'string') return 'должно быть строкой';
      if (spec.min && raw.length < spec.min) return `минимум ${spec.min} символов`;
      if (spec.max && raw.length > spec.max) return `максимум ${spec.max} символов`;
      return null;
    }
    case 'int': {
      const n = Number(raw);
      if (!Number.isInteger(n)) return 'должно быть целым числом';
      if (spec.min !== undefined && n < spec.min) return `не меньше ${spec.min}`;
      if (spec.max !== undefined && n > spec.max) return `не больше ${spec.max}`;
      return null;
    }
    case 'email':
      return typeof raw === 'string' && EMAIL_RE.test(raw) && raw.length <= 254 ? null : 'некорректный email';
    case 'date':
      return isDateString(raw) ? null : 'дата в формате ГГГГ-ММ-ДД';
    case 'enum':
      return spec.values.includes(raw) ? null : `допустимые значения: ${spec.values.join(', ')}`;
    case 'url': {
      try {
        const u = new URL(raw);
        return ['http:', 'https:'].includes(u.protocol) ? null : 'ссылка должна начинаться с http:// или https://';
      } catch {
        return 'некорректная ссылка';
      }
    }
    default:
      throw new Error(`Неизвестный тип поля: ${spec.type}`);
  }
}

module.exports = { validate };
