'use strict';
// Composition root: здесь создаются репозитории и сервисы и связываются
// зависимостями. Сервисы получают зависимости параметрами (DI), а не
// импортируют их напрямую, поэтому в тестах их легко подменить.
const { systemClock } = require('./utils/clock');
const { createUserRepository } = require('./repositories/userRepository');
const { createListingRepository } = require('./repositories/listingRepository');
const { createAuthService } = require('./services/authService');
const { createListingService } = require('./services/listingService');

function createContainer({ config, db, fileStorage, clock = systemClock }) {
  const repos = {
    users: createUserRepository(db),
    listings: createListingRepository(db),
  };

  const services = {};
  services.auth = createAuthService({ userRepo: repos.users, config });
  services.listings = createListingService({
    db, listingRepo: repos.listings, fileStorage, config,
  });

  return { config, db, clock, fileStorage, repos, services };
}

module.exports = { createContainer };
