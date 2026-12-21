# Развёртывание на VPS (Ubuntu 22.04/24.04)

## 1. Подготовка сервера

```bash
sudo apt update && sudo apt install -y git nginx build-essential
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo useradd --system --create-home --home-dir /opt/staynest staynest
```

## 2. Код и настройки

```bash
sudo -u staynest git clone https://github.com/<you>/staynest.git /opt/staynest
cd /opt/staynest
sudo -u staynest npm ci --omit=dev
sudo -u staynest cp .env.example .env
sudo -u staynest nano .env      # NODE_ENV=production, BASE_URL=http://<IP или домен>, SESSION_SECRET=<случайная строка>
sudo -u staynest mkdir -p data uploads
sudo -u staynest npm run seed   # демо-данные (по желанию)
```

Сгенерировать `SESSION_SECRET`:
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## 3. Запуск как сервис

Вариант А — **systemd** (рекомендуется):

```bash
sudo cp deploy/staynest.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now staynest     # enable = автозапуск после перезагрузки
systemctl status staynest
journalctl -u staynest -f                # логи
```

Вариант Б — **pm2**:

```bash
sudo npm i -g pm2
sudo -u staynest pm2 start ecosystem.config.js
sudo -u staynest pm2 save
sudo env PATH=$PATH pm2 startup systemd -u staynest --hp /opt/staynest
```

## 4. nginx

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/staynest
sudo nano /etc/nginx/sites-available/staynest   # server_name
sudo ln -s /etc/nginx/sites-available/staynest /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

HTTPS (если есть домен): `sudo apt install certbot python3-certbot-nginx && sudo certbot --nginx`.
После этого поменяйте `BASE_URL` на `https://...` и перезапустите сервис.

## 5. Проверка устойчивости

```bash
curl http://localhost:3000/health                 # {"status":"ok"}
sudo kill -9 $(pgrep -f "node src/server.js")     # «падение» — через 3 с сервис снова работает
systemctl status staynest
sudo reboot                                       # после загрузки сайт открывается сам
```

## 6. Обновление

```bash
cd /opt/staynest && sudo -u staynest git pull && sudo -u staynest npm ci --omit=dev
sudo systemctl restart staynest    # миграции применяются автоматически при старте
```

## Что происходит после перезагрузки

systemd (или pm2 startup) запускает приложение. При старте применяются новые миграции,
затем планировщик сразу выполняет все фоновые задачи: снимает удержания, срок которых
истёк, пока сервер был выключен, возвращает залоги, публикует отзывы и заново
импортирует внешние календари. Все данные лежат в `data/app.db` и `uploads/` и не теряются.
