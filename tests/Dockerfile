FROM composer:2 AS vendor

WORKDIR /tests
COPY composer.json ./
RUN composer install --no-interaction --prefer-dist --no-progress

FROM php:8.2-cli
RUN apt-get update \
  && apt-get install -y git unzip \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /tests
COPY --from=vendor /tests/vendor /tests/vendor
COPY . /tests

ENTRYPOINT ["vendor/bin/codecept"]
CMD ["run", "-c", "codeception.yml"]
