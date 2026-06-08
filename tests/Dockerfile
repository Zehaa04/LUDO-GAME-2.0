FROM php:8.2-cli AS vendor
RUN apt-get update \
  && apt-get install -y git unzip libzip-dev \
  && docker-php-ext-install zip \
  && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /tests
COPY composer.json composer.lock ./
RUN composer install --no-interaction --prefer-dist --no-progress

FROM php:8.2-cli
RUN apt-get update \
  && apt-get install -y git unzip libzip-dev \
  && docker-php-ext-install zip \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /tests
COPY --from=vendor /tests/vendor /tests/vendor
COPY . /tests

ENTRYPOINT ["vendor/bin/codecept"]
CMD ["run", "-c", "codeception.yml"]
