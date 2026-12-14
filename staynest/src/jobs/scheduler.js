'use strict';
// Простой планировщик фоновых задач на setInterval. Задачи идемпотентны:
// после перезапуска сервера они просто доделают всё, что «просрочилось».
function createScheduler({ jobs, logger = console }) {
  const timers = [];

  async function runJob(job) {
    try {
      const count = await job.run();
      if (count) logger.log(`[scheduler] ${job.name}: обработано ${count}`);
    } catch (err) {
      logger.error(`[scheduler] ${job.name}: ошибка`, err);
    }
  }

  return {
    start() {
      for (const job of jobs) {
        runJob(job); // сразу при старте — догоняем пропущенное за время простоя
        timers.push(setInterval(() => runJob(job), job.intervalMs).unref());
      }
    },
    stop() {
      timers.splice(0).forEach(clearInterval);
    },
    runAll: () => Promise.all(jobs.map(runJob)),
  };
}

module.exports = { createScheduler };
