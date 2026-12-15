# User stories

Who uses slotlock and what each of them needs. Every story lists the checks
that prove it, and the test that covers it.

Roles:

- **Venue staff**: someone working for one company (tenant) who takes bookings
  for that company's tables, rooms or courts.
- **Company owner**: signs in for the company and reads its booking report.
- **Other tenant**: any other company on the same platform. Its data must never
  reach ours, and ours must never reach it.

## 1. Sign in

> As **venue staff**, I want to sign in with my email and password, so that I
> get my company's API token and can work with its data.

Acceptance criteria:

- Valid credentials return `200` with the company's token and name.
- Wrong credentials return `422` with a field error, and no token.
- The token returned works on the next request.

Covered by `tests/Feature/Auth/LoginTest.php` (3 tests).

## 2. See what can be booked

> As **venue staff**, I want to list my company's resources (tables, rooms),
> so that I can pick one to book.

Acceptance criteria:

- `GET /api/resources` returns only resources of the caller's company.
- A request with no token, or an unknown token, returns `401`.

Covered by `BookingCrudTest` ("lists the tenant resources") and
`TenantIsolationTest` ("rejects a request with no token").

## 3. Check availability for a day

> As **venue staff**, I want to see the booked slots of one resource on one
> day, so that I offer the guest a free time.

Acceptance criteria:

- `GET /api/resources/{id}/availability?date=YYYY-MM-DD` returns the booked
  slot start times for that day, in order.
- A booking made after the first read shows up on the very next read (the cache
  is cleared on every booking, not left to expire).
- Asking for another tenant's resource returns `404`, so its existence is not
  revealed.

Covered by `CacheInvalidationTest` and `TenantIsolationTest`.

## 4. Book a slot

> As **venue staff**, I want to book a resource for a guest at a time, so that
> the slot is held for them.

Acceptance criteria:

- A valid booking returns `201` with the booking row, status `confirmed`.
- `slot_end` must be after `slot_start`; missing or wrong fields return `422`.
- A resource that is not in the given branch returns `422`.
- A resource that belongs to another tenant returns `403`.

Covered by `BookingCrudTest` (creates, validates, wrong branch) and
`TenantIsolationTest` (another tenant's resource).

## 5. Never double-book

> As **venue staff**, I want a slot that someone else just took to be refused,
> so that two guests never turn up for the same table at the same time.

Acceptance criteria:

- Booking the same resource and slot twice returns `409` the second time.
- When two requests race for the same slot at the same moment, exactly one
  booking row exists afterwards and the other request gets `409`.

Covered by `BookingCrudTest` ("rejects a second booking … with 409") and
`DoubleBookingRaceTest`, which opens two real MySQL connections.

## 6. Read a booking back

> As **venue staff**, I want to open a booking by its id, so that I can confirm
> the details with the guest.

Acceptance criteria:

- `GET /api/bookings/{id}` returns the booking for its own tenant.
- The id of another tenant's booking returns `403`.

Covered by `BookingCrudTest` ("reads a booking back by id") and
`TenantIsolationTest` ("returns 403 when reading another tenant booking").

## 7. Booking report across branches

> As a **company owner**, I want one list of bookings across all my branches,
> so that I see the whole day in one place.

Acceptance criteria:

- `GET /api/reports/bookings` returns every booking of the caller's company,
  across branches.
- It never includes another tenant's bookings. (The `bug/unscoped-report`
  branch drops the scope on purpose, and this test fails there.)

Covered by `TenantIsolationTest` ("excludes another tenant bookings from the
cross-branch report").

## 8. Use it from a browser

> As **venue staff** at the front desk, I want to sign in, pick a day and a
> table, see which hours are free and book a guest in, so that I do not need curl.

Acceptance criteria:

- The front desk in `web/` signs in to the staff member's own company and shows
  the company's name, its tables with seats and how many hours are booked.
- The chosen day shows each table's hours from 12:00 to 22:00 as free or booked,
  and every booking that day with its time, guest, table and booking number.
- Picking a free hour and a guest name books it; the hour then shows as booked.
- A `409` shows "21:00 on Table 1 is already taken. Pick another time." (with
  the real hour and table) and refreshes the day; any other failure shows "The
  booking did not go through. Try again.".

Built in `web/src/app/app.ts`, `slots.ts` and `api.service.ts`; the page
screenshots in the README come from `web/e2e/screenshots.mjs`, which books
through this screen and makes a second host take an hour first to show the `409`.
