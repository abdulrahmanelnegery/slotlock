# Flows

How a request moves through the code, drawn from the classes that handle it.
Class and method names match `api/app/`.

## Sign in

```mermaid
sequenceDiagram
    autonumber
    actor Staff as Venue staff
    participant API as AuthController
    participant DB as MySQL
    Staff->>API: POST /api/login {email, password}
    API->>DB: find user by email
    alt user found and Hash::check passes
        API-->>Staff: 200 {token, company}
    else wrong email or password
        API-->>Staff: 422 {errors.email}
    end
```

## Every tenant request

`ResolveCompany` runs before every route except `/api/login`. It turns the
bearer token into a company and binds it into the request-scoped
`CurrentCompany`. From then on, `CompanyScope` adds `where company_id = ?` to
every query on a tenant-owned model, and `BelongsToCompany` stamps
`company_id` on every insert.

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant MW as ResolveCompany
    participant CC as CurrentCompany
    participant C as Controller
    participant Scope as CompanyScope
    participant DB as MySQL
    Client->>MW: request with Authorization: Bearer <token>
    MW->>DB: companies where api_token = token
    alt no token or unknown token
        MW-->>Client: 401 Unauthenticated.
    else company found
        MW->>CC: set(company)
        MW->>C: next(request)
        C->>Scope: Booking / Resource query
        Scope->>DB: ... where company_id = CurrentCompany id
        DB-->>C: only this tenant's rows
        C-->>Client: 200
    end
```

## Book a slot (the concurrency-safe path)

```mermaid
sequenceDiagram
    autonumber
    actor Staff as Venue staff
    participant Req as StoreBookingRequest
    participant Ctl as BookingController
    participant Svc as BookingService
    participant Repo as EloquentBookingRepository
    participant DB as MySQL
    participant Cache as AvailabilityQuery (Redis)
    Staff->>Req: POST /api/bookings
    Req->>Req: validate fields (422 on failure)
    Req->>Ctl: BookingData DTO
    Ctl->>Svc: book(data)
    Svc->>Repo: resourceForBranch(resource, branch)
    alt resource not in this tenant's branch
        Svc-->>Staff: 422 ResourceNotInBranch, or 403 CrossTenant
    end
    Svc->>DB: BEGIN
    Svc->>Repo: slotIsHeld(resource, slot_start)
    Repo->>DB: SELECT ... FOR UPDATE
    alt slot already booked
        Svc->>DB: ROLLBACK
        Svc-->>Staff: 409 SlotUnavailable
    else slot free
        Svc->>Repo: create(data)
        Repo->>DB: INSERT booking
        Svc->>DB: COMMIT
        Svc->>Cache: forget(company, resource, day)
        Ctl-->>Staff: 201 {data: booking}
    end
```

If the insert still hits `unique(resource_id, slot_start)`, or the lock wait
times out, or MySQL reports a deadlock (driver codes 1062, 1205, 1213),
`BookingService` maps it to the same `409`.

## Two requests race for one slot

This is what `tests/Feature/Booking/DoubleBookingRaceTest.php` drives with two
real MySQL connections.

```mermaid
sequenceDiagram
    autonumber
    participant A as Connection 1
    participant DB as MySQL row lock
    participant B as Connection 2 (real BookingService)
    A->>DB: BEGIN, SELECT ... FOR UPDATE (slot), INSERT (not committed)
    B->>DB: SET innodb_lock_wait_timeout = 3
    B->>DB: BEGIN, SELECT ... FOR UPDATE (same slot)
    Note over B,DB: blocked by connection 1's lock
    DB-->>B: lock wait timeout (driver error 1205)
    B-->>B: mapped to SlotUnavailableException (409)
    A->>DB: COMMIT
    Note over A,B: exactly one booking row exists
```

In normal traffic the first request commits quickly, so the second one wakes
up, sees the slot as held and gets the same `409`.

## Read availability (cache-aside)

```mermaid
flowchart LR
    R["GET /resources/{id}/availability?date="] --> K{"Redis key<br/>availability:company:resource:date"}
    K -- hit --> OUT["200 booked_slots"]
    K -- miss --> Q["SELECT slot_start<br/>for that day"] --> S["store in Redis, TTL 300 s"] --> OUT
    W["POST /bookings succeeds"] --> F["Cache::forget(same key)"]
    F -. next read is a miss .-> K
```

## Booking by id across tenants

`{booking}` is bound in `AppServiceProvider` without the global scope, then
checked against `CurrentCompany`. A foreign id gets a deliberate `403`
(`CrossTenantException`), not a `404`. A foreign resource id on the
availability route is resolved through the scope and gets `404`.

```mermaid
flowchart TD
    A["GET /api/bookings/{id}"] --> B["Route::bind finds the row<br/>without CompanyScope"]
    B --> C{"booking.company_id ==<br/>CurrentCompany id?"}
    C -- yes --> D["200 booking"]
    C -- no --> E["403 CrossTenantException"]
```
