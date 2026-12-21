'use strict';
// Разовый автовозврат залогов: брони в checked_out, у которых истёк срок спора,
// переводятся в completed от имени system. Это же делает планировщик в
// работающем сервере; скрипт удобен для cron и для демонстрации.
//   npm run release-deposits
//   DEPOSIT_REFUND_MINUTES=1 npm run release-deposits   — короткий порог для демо
const config = require('../src/config');
const { openDatabase } = require('../src/db/connection');
const { migrate } = require('../src/db/migrate');
const { nullFileStorage } = require('../src/services/fileStorage');
const { createContainer } = require('../src/container');

const db = openDatabase(config.dbPath);
migrate(db);
const { services } = createContainer({ config, db, fileStorage: nullFileStorage });
const count = services.bookings.autoReleaseDeposits();
console.log(`Залогов возвращено автоматически: ${count} (порог ${config.depositRefundMinutes} мин. после выезда)`);
db.close();
