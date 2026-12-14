'use strict';
const crypto = require('node:crypto');
const path = require('node:path');
const multer = require('multer');
const { badRequest } = require('../../errors');

const ALLOWED = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

function createUploader(config) {
  const storage = multer.diskStorage({
    destination: config.uploadDir,
    filename: (req, file, cb) => cb(null, `${crypto.randomBytes(12).toString('hex')}${ALLOWED[file.mimetype]}`),
  });
  const upload = multer({
    storage,
    limits: { fileSize: config.maxPhotoMb * 1024 * 1024, files: config.maxPhotosPerUpload },
    fileFilter: (req, file, cb) => {
      if (ALLOWED[file.mimetype]) return cb(null, true);
      cb(badRequest(`Файл «${file.originalname}»: разрешены только JPG, PNG и WEBP`));
    },
  });

  const actUpload = multer({
    storage,
    limits: { fileSize: config.maxPhotoMb * 1024 * 1024, files: config.maxActPhotos },
    fileFilter: (req, file, cb) => {
      if (!/^room_\d+$/.test(file.fieldname)) return cb(badRequest('Неожиданное поле с файлом'));
      if (ALLOWED[file.mimetype]) return cb(null, true);
      cb(badRequest(`Файл «${file.originalname}»: разрешены только JPG, PNG и WEBP`));
    },
  });

  // Оборачиваем multer, чтобы его ошибки стали понятными AppError
  const wrap = (mw) => (req, res, next) => mw(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const messages = {
        LIMIT_FILE_SIZE: `Фото должно быть не больше ${config.maxPhotoMb} МБ`,
        LIMIT_FILE_COUNT: 'Слишком много фото за один раз',
      };
      return next(badRequest(messages[err.code] || `Ошибка загрузки: ${err.message}`));
    }
    next(err);
  });

  return {
    photos: (field) => wrap(upload.array(field, config.maxPhotosPerUpload)),
    // Фото акта: поля room_<id>, по несколько фото на комнату
    actPhotos: () => wrap(actUpload.any()),
  };
}

const fileNames = (files) => (files || []).map((f) => path.basename(f.filename));

module.exports = { createUploader, fileNames };
