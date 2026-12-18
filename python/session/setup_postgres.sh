#!/usr/bin/env bash
# Первичная настройка PostgreSQL на Fedora для проекта TaskFlow.
# Запуск: sudo bash setup_postgres.sh
set -euo pipefail

DATA=/var/lib/pgsql/data

# 1. Инициализировать кластер, если его ещё нет
if [ ! -f "$DATA/PG_VERSION" ]; then
    postgresql-setup --initdb
fi

# 2. Разрешить вход по паролю через localhost (в Fedora по умолчанию стоит ident)
sed -i -E 's/^(host\s+all\s+all\s+(127\.0\.0\.1\/32|::1\/128)\s+)ident$/\1scram-sha-256/' "$DATA/pg_hba.conf"

# 3. Запустить и включить автозапуск
systemctl enable postgresql
systemctl restart postgresql

# 4. Пользователь и база для проекта (CREATEDB нужен, чтобы работали тесты)
sudo -u postgres psql -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'taskflow') THEN
        CREATE ROLE taskflow LOGIN PASSWORD 'taskflow' CREATEDB;
    END IF;
END $$;
SQL
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname = 'taskflow'" | grep -q 1 \
    || sudo -u postgres createdb -O taskflow taskflow

echo "PostgreSQL готов: база taskflow, пользователь taskflow / taskflow"
