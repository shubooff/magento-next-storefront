FROM php:8.5-fpm

ARG HOST_UID=1000
ARG HOST_GID=1000

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      git unzip rsync procps default-mysql-client \
      libfreetype6-dev libjpeg62-turbo-dev libpng-dev libwebp-dev \
      libicu-dev libxml2-dev libxslt1-dev libzip-dev libsodium-dev \
 && docker-php-ext-configure gd --with-freetype --with-jpeg --with-webp \
 && docker-php-ext-install -j"$(nproc)" bcmath ftp gd intl pdo_mysql soap sockets xsl zip \
 && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
COPY php.ini /usr/local/etc/php/conf.d/zz-magento.ini
COPY fpm-pool.conf /usr/local/etc/php-fpm.d/zz-magento.conf

# Run as the host user so files written to the bind mount keep their owner.
RUN if ! getent group "${HOST_GID}" >/dev/null; then groupadd -g "${HOST_GID}" app; fi \
 && useradd -m -u "${HOST_UID}" -g "${HOST_GID}" -s /bin/bash app \
 && mkdir -p /home/app/.composer \
 && chown -R "${HOST_UID}:${HOST_GID}" /home/app

ENV COMPOSER_HOME=/home/app/.composer
WORKDIR /var/www/html
USER app
