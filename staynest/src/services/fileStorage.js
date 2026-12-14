'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Работа с загруженными файлами на диске. Вынесено отдельно, чтобы сервисы
// не зависели от файловой системы и в тестах её можно было подменить.
function createFileStorage(uploadDir) {
  fs.mkdirSync(uploadDir, { recursive: true });
  return {
    dir: uploadDir,
    remove(fileNames = []) {
      for (const name of fileNames) {
        const safe = path.basename(name);
        fs.rm(path.join(uploadDir, safe), { force: true }, () => {});
      }
    },
  };
}

const nullFileStorage = { dir: null, remove() {} };

module.exports = { createFileStorage, nullFileStorage };
