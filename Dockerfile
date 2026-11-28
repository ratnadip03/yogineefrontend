# Stage 1: Build React/Vite storefront & admin bundle
FROM node:20-alpine AS frontend-builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts ./
COPY src ./src
COPY public ./public

ENV VITE_DATA_MODE=api
ENV VITE_API_BASE_URL=/api/v1
ENV VITE_APP_NAME="Yoginee Healthcare"
ENV VITE_DEV_MODE=false

RUN npm run build

# Stage 2: Install PHP 8.4 + Laravel dependencies + Apache runtime
FROM php:8.4-apache

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    unzip \
    libpng-dev \
    libjpeg62-turbo-dev \
    libwebp-dev \
    libfreetype6-dev \
    libzip-dev \
    libpq-dev \
    && docker-php-ext-configure gd --with-freetype --with-jpeg --with-webp \
    && docker-php-ext-install -j$(nproc) pdo pdo_mysql pdo_pgsql gd zip bcmath opcache \
    && a2enmod rewrite headers \
    && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# Configure Apache VirtualHost explicitly with AllowOverride All for Laravel + SPA routing
RUN printf "<VirtualHost *:10000>\n\
    DocumentRoot /var/www/html/backend/public\n\
    <Directory /var/www/html/backend/public>\n\
        Options -Indexes +FollowSymLinks\n\
        AllowOverride All\n\
        Require all granted\n\
    </Directory>\n\
    ErrorLog \${APACHE_LOG_DIR}/error.log\n\
    CustomLog \${APACHE_LOG_DIR}/access.log combined\n\
</VirtualHost>\n" > /etc/apache2/sites-available/000-default.conf \
    && printf "Listen 10000\n" > /etc/apache2/ports.conf

RUN printf "upload_max_filesize = 35M\npost_max_size = 40M\nmemory_limit = 256M\n" > /usr/local/etc/php/conf.d/uploads.ini

WORKDIR /var/www/html/backend

COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --optimize-autoloader --no-interaction --no-scripts

COPY backend ./
RUN composer dump-autoload --optimize

# Bundle compiled React SPA assets cleanly inside Laravel public/
COPY --from=frontend-builder /app/dist /tmp/frontend-dist
RUN cp -r /tmp/frontend-dist/* /var/www/html/backend/public/ \
    && mv /var/www/html/backend/public/index.html /var/www/html/backend/public/spa.html \
    && rm -rf /tmp/frontend-dist

COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh \
    && sed -i 's/\r$//' /usr/local/bin/entrypoint.sh

EXPOSE 10000

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
