'use strict';
// Источник текущего времени. В тестах подменяется на управляемые «часы».
const systemClock = { now: () => new Date() };

function fakeClock(start) {
  let current = new Date(start);
  return {
    now: () => new Date(current),
    set: (value) => { current = new Date(value); },
    advanceMinutes: (m) => { current = new Date(current.getTime() + m * 60_000); },
    advanceHours: (h) => { current = new Date(current.getTime() + h * 3_600_000); },
    advanceDays: (d) => { current = new Date(current.getTime() + d * 86_400_000); },
  };
}

module.exports = { systemClock, fakeClock };
