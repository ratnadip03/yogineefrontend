#!/usr/bin/env bash
set -euo pipefail

cd /var/www/html/backend
[ -f .env ] || touch .env

PORT="${PORT:-10000}"

# Configure Apache to listen on Render's injected PORT
sed -ri "s/Listen [0-9]+/Listen ${PORT}/" /etc/apache2/ports.conf
sed -ri "s/<VirtualHost \*:[0-9]+>/<VirtualHost *:${PORT}>/" /etc/apache2/sites-available/000-default.conf

# Derive public Render URL defaults cleanly if RENDER_EXTERNAL_URL is provided
if [ -n "${RENDER_EXTERNAL_URL:-}" ]; then
  if [ -z "${APP_URL:-}" ] || [ "${APP_URL}" = "http://localhost:5173" ]; then
    export APP_URL="${RENDER_EXTERNAL_URL}"
  fi
  export FRONTEND_URL="${FRONTEND_URL:-${RENDER_EXTERNAL_URL}}"
  export SESSION_SECURE_COOKIE="${SESSION_SECURE_COOKIE:-true}"
  export GOOGLE_REDIRECT_URI="${GOOGLE_REDIRECT_URI:-${APP_URL%/}/auth/google/callback}"
  export ADMIN_GOOGLE_REDIRECT_URI="${ADMIN_GOOGLE_REDIRECT_URI:-${APP_URL%/}/auth/admin/google/callback}"
fi

if [ -n "${RENDER_EXTERNAL_HOSTNAME:-}" ]; then
  case ",${SANCTUM_STATEFUL_DOMAINS:-}," in
    *",${RENDER_EXTERNAL_HOSTNAME},"*) ;;
    *)
      if [ -n "${SANCTUM_STATEFUL_DOMAINS:-}" ]; then
        export SANCTUM_STATEFUL_DOMAINS="${SANCTUM_STATEFUL_DOMAINS},${RENDER_EXTERNAL_HOSTNAME}"
      else
        export SANCTUM_STATEFUL_DOMAINS="${RENDER_EXTERNAL_HOSTNAME}"
      fi
      ;;
  esac
fi

mkdir -p \
  storage/framework/sessions \
  storage/framework/views \
  storage/framework/cache/data \
  storage/logs \
  storage/app/public/banners \
  storage/app/public/uploads \
  storage/app/public/reviews \
  bootstrap/cache

chown -R www-data:www-data storage bootstrap/cache
rm -rf public/storage
php artisan storage:link || true

# Retry DB connection briefly on cold boot while Render PostgreSQL wakes
for i in 1 2 3 4 5; do
  if php artisan migrate --force; then
    break
  fi
  echo "Waiting for database ($i/5)..."
  sleep 3
done

php artisan db:seed --class=CatalogSeeder --force || true
php artisan config:clear
php artisan route:cache || true
php artisan view:cache || true

exec apache2-foreground
