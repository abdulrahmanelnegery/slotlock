# slotlock

Table bookings for restaurant groups: a multi-tenant Laravel API with a concurrency-safe reservation path, and an Angular front desk that hosts book tables from.

[![CI](https://github.com/abdulrahmanelnegery/slotlock/actions/workflows/ci.yml/badge.svg)](https://github.com/abdulrahmanelnegery/slotlock/actions/workflows/ci.yml)

A reference implementation of three things a booking backend has to get right:
multi-tenant isolation, a concurrency-safe reservation path, and cache-aside
reads with explicit invalidation. It is a Laravel API with a small Angular
front desk that hosts use on a service day: pick a date, see every table's
free and booked hours, and book a guest in. A worked example, not a framework:
read it, lift the parts you need.

## Documentation

| Document | What is in it |
|---|---|
| [User stories](docs/USER-STORIES.md) | Who uses it, what they need, the acceptance checks and the test behind each |
| [Flows](docs/FLOWS.md) | Sequence diagrams: sign in, tenant resolution, booking under a row lock, the race, cache-aside reads |
| [Architecture](docs/ARCHITECTURE.md) | System diagram, the API's layers, the patterns and where they live |
| [Data model](docs/DATA-MODEL.md) | ER diagram from the migrations and the keys that matter |
| [Tests](docs/TESTS.md) | What the 17 tests prove, measured on a real run |

## Screenshots

### The front desk

Captured by Playwright from the real web app against the real API on seeded
demo data (`web/e2e/screenshots.mjs`, run by the Page screenshots workflow).

**Sign in.** The demo button fills in the seeded Northwind account.

![Sign in](docs/screenshots/pages/01-sign-in.png)

**The service day.** Each table's hours from 12:00 to 22:00, free or booked, and every booking that day.

![Service day](docs/screenshots/pages/02-floor.png)

**Pick a free hour and name the guest.**

![Pick a time](docs/screenshots/pages/03-pick-a-time.png)

**Booked.** The hour locks and the booking joins the day's list.

![Booked](docs/screenshots/pages/04-booked.png)

**Two hosts, one hour.** Another host books 21:00 on Table 1 first; this host's
attempt gets the API's `409` and the hour shows as taken.

![Slot taken](docs/screenshots/pages/05-slot-taken.png)

On a phone:

<p>
  <img src="docs/screenshots/pages/mobile-01-sign-in.png" alt="Sign in on a phone" width="260">
  <img src="docs/screenshots/pages/mobile-02-floor.png" alt="Service day on a phone" width="260">
</p>

### The API

Captured from the API running locally on seeded demo data (tenants
"Northwind" and "Acme"); the commands are real and so are the responses.

**Book a slot, then try the same slot again: `201`, then `409`.**

![Booking and conflict](docs/screenshots/api-booking-and-conflict.png)

**Another tenant cannot read the booking, and its report holds only its own.**

![Tenant isolation](docs/screenshots/api-tenant-isolation.png)

## Why this exists

Booking systems fail in two boring, predictable ways. They leak data across
tenants (company A reads company B's reservations through an endpoint someone
forgot to scope), and they double-book a slot when two requests race for it.
This repo shows one clean way to prevent both, with tests that actually drive
the race rather than asserting around it.

## How it works

### Tenant isolation

`ResolveCompany` middleware turns a bearer token into the current `Company` and
binds it into a request-scoped `CurrentCompany`. A global Eloquent scope
(`CompanyScope`) then filters every query on a tenant-owned model by
`company_id`, and the `BelongsToCompany` trait stamps `company_id` on every
insert. Collection endpoints rely on the scope; direct `{booking}` id lookups
add an explicit ownership check so a cross-tenant id gets a deliberate 403
instead of a 404 that hides whether the record exists.

The scoped `{booking}` lookup and the report endpoint both back this up; see
`app/Http/Controllers/ReportController.php` and the `Route::bind` in
`app/Providers/AppServiceProvider.php`.

There is a branch, `bug/unscoped-report`, where the cross-branch report endpoint
drops the global scope. On `main` the endpoint is scoped and the isolation test
passes; check out that branch and the same test fails, which is the point of
keeping it.

### Double-booking prevention

`BookingService::book()` wraps the check-and-insert in a transaction and takes
`SELECT ... FOR UPDATE` on the `(resource_id, slot_start)` row, so a second
request blocks until the first commits and then sees the slot as taken. A
`unique(resource_id, slot_start)` constraint is the backstop: if anything ever
slips past the lock, the insert fails and is mapped to the same 409.

### Cache-aside with explicit invalidation

`AvailabilityQuery` reads booked slots through Redis with a short TTL. Every
booking write calls `Cache::forget` for the exact key rather than waiting for
the TTL to lapse, so a booking is visible on the next read immediately.

### Code structure

Each layer has one job, and the layers talk through constructor-injected
classes and interfaces:

```
HTTP request
  → ResolveCompany middleware      sets CurrentCompany (request-scoped)
  → StoreBookingRequest            validates, builds a BookingData DTO
  → BookingController              thin: calls the service, returns a resource
  → BookingService                 the booking rules and the lock
      → BookingRepository          interface; EloquentBookingRepository does the SQL
      → AvailabilityQuery          cached read of booked slots
  ← DomainException subclasses     mapped to 403 / 409 / 422 in bootstrap/app.php
```

| Pattern | Where | Why |
|---|---|---|
| Service layer | `app/Services/BookingService.php` | The reservation rules live in one class, not in controllers |
| Repository (interface + Eloquent implementation) | `app/Repositories/`, bound in `AppServiceProvider` | The service depends on what it needs, not on Eloquent; the lock query has one home |
| Data transfer object | `app/DataTransferObjects/BookingData.php` | A typed, immutable booking request instead of a raw array |
| Query object + cache-aside | `app/Queries/AvailabilityQuery.php` | Read path kept apart from writes, invalidated on every booking |
| Global scope + trait | `CompanyScope`, `BelongsToCompany` | Tenant filtering cannot be forgotten on a single query |
| Exception hierarchy | `app/Exceptions/DomainException.php` and subclasses | Each business failure names its own HTTP status, mapped in one place |

## The concurrency test

`api/tests/Feature/Booking/DoubleBookingRaceTest.php`

It opens **two real MySQL connections**. Connection 1 starts a transaction,
takes the row lock on the slot, inserts, and holds the transaction open.
Connection 2 runs the real `BookingService` against the same database on a
separate connection; its transaction contends for the same row, hits a
lock-wait timeout, and the service maps that to `SlotUnavailableException`.
Exactly one booking row exists at the end. A single-threaded test cannot prove
this: calling `book()` twice in a row never makes the two paths contend.

Run just this test:

```bash
cd api
vendor/bin/pest tests/Feature/Booking/DoubleBookingRaceTest.php
```

## Run

### With Docker for the services, PHP on your machine

```bash
# 1. MySQL 8 + Redis 7 (also creates the mtb_test database)
docker compose up -d mysql redis

# 2. API
cd api
cp .env.example .env
composer install
php artisan key:generate
php artisan migrate --seed
php artisan serve            # http://localhost:8000

# 3. Web client (separate shell)
cd web
npm ci
npm start                    # http://localhost:4200
```

### Everything in Docker

`docker compose up -d` also builds and starts the API from `api/Dockerfile`
on port 8000. Run the key and migration steps inside it once:

```bash
docker compose up -d
docker compose exec php sh -c "cp -n .env.example .env && php artisan key:generate && php artisan migrate --seed"
```

CI builds this image on every push (the `docker image` job).

### Without Docker

Install PHP 8.4 with `pdo_mysql` and `redis`, MySQL 8 and Redis 7 yourself,
create the `mtb` and `mtb_test` databases, then follow steps 2 and 3 above.

Seeded tokens: `northwind-demo-token` and `acme-demo-token`. Seeded logins:
`owner@northwind.test` / `owner@acme.test`, password `password`. These are
local demo values only.

### Environment

From `api/.env.example`; the defaults work with `docker compose`.

| Variable | Default | Used for |
|---|---|---|
| `APP_KEY` | empty, set by `php artisan key:generate` | Laravel encryption key |
| `APP_URL` | `http://localhost:8000` | Base URL of the API |
| `DB_HOST`, `DB_PORT` | `127.0.0.1`, `3306` | MySQL |
| `DB_DATABASE` | `mtb` | App database (tests use `mtb_test`, set in `phpunit.xml`) |
| `DB_USERNAME`, `DB_PASSWORD` | as in `.env.example` and `docker-compose.yml` | Local MySQL only; set your own anywhere else |
| `CACHE_STORE` | `redis` | Availability cache |
| `REDIS_HOST`, `REDIS_PORT` | `127.0.0.1`, `6379` | Redis |
| `REDIS_CLIENT` | `phpredis` | Needs the `redis` PHP extension |

### Tests

```bash
cd api && composer test      # Pint + PHPStan (level 6) + Pest
cd web && npm run lint && npm run build
```

The Pest suite talks to a real MySQL database (`mtb_test`) and real Redis;
`docker compose up` provides both. CI runs the same on PHP 8.4.

## Stack

Laravel API (PHP 8.4, slim skeleton, MySQL 8, Redis, Pest, PHPStan/Larastan
level 6, Pint) + Angular standalone client (TypeScript, ESLint, Karma/Jasmine).

## License

[MIT](LICENSE). Copyright (c) 2026 Abdulrahman Elnegery.
