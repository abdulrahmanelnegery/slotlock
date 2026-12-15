# Architecture

slotlock is two apps in one repository: a Laravel API in `api/` and an Angular
client in `web/`. MySQL holds the data and Redis holds the availability cache.

## System

```mermaid
flowchart LR
    U["Venue staff<br/>(browser)"] --> W["Angular front desk<br/>web/ :4200"]
    W -- "JSON over HTTP<br/>Bearer company token" --> A["Laravel API<br/>api/ :8000"]
    C["curl / other clients"] --> A
    A -- "bookings, resources,<br/>row locks" --> M[("MySQL 8")]
    A -- "availability cache" --> R[("Redis 7")]
```

## Layers inside the API

Each layer has one job and talks to the next through constructor injection.
`BookingRepository` is an interface, bound to `EloquentBookingRepository` in
`AppServiceProvider`.

```mermaid
flowchart TD
    subgraph HTTP["HTTP layer"]
        MW["ResolveCompany<br/>middleware"]
        FR["StoreBookingRequest<br/>LoginRequest"]
        CT["AuthController<br/>ResourceController<br/>AvailabilityController<br/>BookingController<br/>ReportController"]
        RS["BookingResource<br/>ResourceResource"]
    end
    subgraph Domain["Domain layer"]
        DTO["BookingData<br/>(immutable DTO)"]
        SV["BookingService<br/>(rules + lock)"]
        EX["DomainException<br/>CrossTenant 403 · NotInBranch 422<br/>SlotUnavailable 409"]
    end
    subgraph Data["Data layer"]
        RI["BookingRepository<br/>(interface)"]
        RE["EloquentBookingRepository"]
        AQ["AvailabilityQuery<br/>(cache-aside)"]
        MD["Models + CompanyScope<br/>+ BelongsToCompany"]
    end
    T["CurrentCompany<br/>(request-scoped)"]
    MW --> T
    FR --> DTO
    CT --> SV
    CT --> RS
    CT --> AQ
    SV --> RI
    RI -. implemented by .-> RE
    SV --> AQ
    SV --> EX
    RE --> MD
    AQ --> MD
    MD --> T
```

## Patterns and where they live

| Pattern | Where | Why |
|---|---|---|
| Service layer | `app/Services/BookingService.php` | The reservation rules live in one class, not in controllers |
| Repository (interface + Eloquent implementation) | `app/Repositories/` | The service depends on what it needs, not on Eloquent; the lock query has one home |
| Data transfer object | `app/DataTransferObjects/BookingData.php` | A typed, immutable booking request instead of a raw array |
| Query object + cache-aside | `app/Queries/AvailabilityQuery.php` | Reads kept apart from writes, cleared on every booking |
| Global scope + trait | `app/Models/Scopes/CompanyScope.php`, `app/Models/Concerns/BelongsToCompany.php` | Tenant filtering cannot be forgotten on a single query |
| Exception hierarchy | `app/Exceptions/` | Each business failure names its own HTTP status, rendered in one place (`bootstrap/app.php`) |

The request flows are drawn in [FLOWS.md](FLOWS.md) and the tables in
[DATA-MODEL.md](DATA-MODEL.md).
