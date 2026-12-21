'use strict';
// Composition root: здесь создаются репозитории и сервисы и связываются
// зависимостями. Сервисы получают зависимости параметрами (DI), а не
// импортируют их напрямую, поэтому в тестах их легко подменить.
const { systemClock } = require('./utils/clock');
const { createUserRepository } = require('./repositories/userRepository');
const { createListingRepository } = require('./repositories/listingRepository');
const { createBookingRepository } = require('./repositories/bookingRepository');
const { createActRepository } = require('./repositories/actRepository');
const { createDisputeRepository } = require('./repositories/disputeRepository');
const { createReviewRepository } = require('./repositories/reviewRepository');
const { createAuthService } = require('./services/authService');
const { createListingService } = require('./services/listingService');
const { createAvailabilityService } = require('./services/availabilityService');
const { createBookingService } = require('./services/bookingService');
const { createActService } = require('./services/actService');
const { createDisputeService } = require('./services/disputeService');
const { createReviewService } = require('./services/reviewService');

function createContainer({ config, db, fileStorage, clock = systemClock }) {
  const repos = {
    users: createUserRepository(db),
    listings: createListingRepository(db),
    bookings: createBookingRepository(db),
    acts: createActRepository(db),
    disputes: createDisputeRepository(db),
    reviews: createReviewRepository(db),
  };

  const services = {};
  services.availability = createAvailabilityService({ bookingRepo: repos.bookings, clock });
  services.auth = createAuthService({ userRepo: repos.users, config });
  services.listings = createListingService({
    db, listingRepo: repos.listings, fileStorage, config, availability: services.availability,
  });
  services.bookings = createBookingService({ db, repos, clock, config, availability: services.availability });
  const shared = { db, repos, clock, bookingService: services.bookings };
  services.acts = createActService({ ...shared, fileStorage });
  services.disputes = createDisputeService(shared);
  services.reviews = createReviewService(shared);

  // Фоновые задачи (запускает планировщик в server.js)
  const tickMs = config.schedulerTickSeconds * 1000;
  const jobs = [
    { name: 'снятие просроченных удержаний', intervalMs: tickMs, run: () => services.bookings.expireHolds() },
    { name: 'автовозврат залога', intervalMs: tickMs, run: () => services.bookings.autoReleaseDeposits() },
    { name: 'публикация отзывов', intervalMs: tickMs, run: () => services.reviews.publishOverdue() },
  ];

  return { config, db, clock, fileStorage, repos, services, jobs };
}

module.exports = { createContainer };
