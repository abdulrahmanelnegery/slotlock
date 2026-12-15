# Tests

Measured on 2026-12-15 by running the Pest suite in `api/` on PHP 8.4.28
against MySQL 8.0 and Redis 7 (the same services CI starts).

**17 tests, 40 assertions, all passing.** The run took 6.8 s; 3.6 s of that is
the race test waiting for MySQL's lock timeout on purpose.

```mermaid
pie showData title Tests per suite (17 total)
    "TenantIsolationTest" : 6
    "BookingCrudTest" : 6
    "LoginTest" : 3
    "DoubleBookingRaceTest" : 1
    "CacheInvalidationTest" : 1
```

| Suite | Tests | What it proves |
|---|---:|---|
| `Feature/TenantIsolation/TenantIsolationTest` | 6 | No list, report, id lookup or booking crosses tenants; no token gets `401` |
| `Feature/Booking/BookingCrudTest` | 6 | List, create (`201`), same slot (`409`), wrong branch (`422`), validation, read back |
| `Feature/Auth/LoginTest` | 3 | Token on valid login, `422` on bad credentials, the token works |
| `Feature/Booking/DoubleBookingRaceTest` | 1 | Two real connections race for one slot; exactly one row is written |
| `Feature/Booking/CacheInvalidationTest` | 1 | A new booking shows on the next availability read |

![Pest run](screenshots/tests-pest.png)

`composer test` also runs Pint (code style) and PHPStan at level 6 before
Pest; CI runs all three on every push and pull request.

The Angular client's unit tests (`web/`, Karma) need a headless Chrome, so they
were not part of this measurement; CI runs the client's lint and build.

## Run them

```bash
docker compose up -d mysql redis
cd api
cp .env.example .env && composer install && php artisan key:generate
composer test
```
