'use strict';
const bcrypt = require('bcryptjs');
const { validate } = require('../validation');
const { conflict, unauthorized } = require('../errors');

// Модератор при регистрации недоступен — его создаёт администратор (seed).
const SELF_REGISTER_ROLES = ['guest', 'host'];

const REGISTER_SCHEMA = {
  name: { type: 'string', label: 'Имя', min: 2, max: 80 },
  email: { type: 'email', label: 'Email' },
  password: { type: 'string', label: 'Пароль', min: 8, max: 128 },
  role: { type: 'enum', label: 'Роль', values: SELF_REGISTER_ROLES },
};

const LOGIN_SCHEMA = {
  email: { type: 'email', label: 'Email' },
  password: { type: 'string', label: 'Пароль' },
};

function createAuthService({ userRepo, config }) {
  return {
    async register(input) {
      const data = validate(input, REGISTER_SCHEMA);
      if (userRepo.existsByEmail(data.email)) throw conflict('Пользователь с таким email уже зарегистрирован');
      const passwordHash = await bcrypt.hash(data.password, config.bcryptRounds);
      const id = userRepo.create({ email: data.email, name: data.name, passwordHash, role: data.role });
      return userRepo.findById(id);
    },

    async login(input) {
      const data = validate(input, LOGIN_SCHEMA);
      const user = userRepo.findByEmailWithHash(data.email);
      const ok = user && (await bcrypt.compare(data.password, user.password_hash));
      if (!ok) throw unauthorized('Неверный email или пароль');
      return userRepo.findById(user.id);
    },
  };
}

module.exports = { createAuthService, SELF_REGISTER_ROLES };
