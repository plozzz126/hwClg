// Альтернатива systemd: запуск через pm2
//   pm2 start ecosystem.config.js && pm2 save && pm2 startup
module.exports = {
  apps: [{
    name: 'staynest',
    script: 'src/server.js',
    instances: 1, // SQLite и планировщик рассчитаны на один процесс
    autorestart: true,
    max_memory_restart: '300M',
    env: { NODE_ENV: 'production' },
  }],
};
