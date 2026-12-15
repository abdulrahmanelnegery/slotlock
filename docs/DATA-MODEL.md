# Data model

Drawn from the migrations in `api/database/migrations/`. Every table below
`companies` carries `company_id`, which is what `CompanyScope` filters on.
Deleting a company cascades to everything it owns.

```mermaid
erDiagram
    COMPANIES ||--o{ USERS : "employs"
    COMPANIES ||--o{ VENUES : "owns"
    COMPANIES ||--o{ BRANCHES : "owns"
    COMPANIES ||--o{ RESOURCES : "owns"
    COMPANIES ||--o{ BOOKINGS : "owns"
    VENUES ||--o{ BRANCHES : "has"
    BRANCHES ||--o{ RESOURCES : "has"
    BRANCHES ||--o{ BOOKINGS : "takes"
    RESOURCES ||--o{ BOOKINGS : "is booked by"

    COMPANIES {
        bigint id PK
        string name
        string api_token UK "64 chars"
        timestamps created_updated
    }
    USERS {
        bigint id PK
        bigint company_id FK
        string name
        string email UK
        string password "bcrypt"
        timestamps created_updated
    }
    VENUES {
        bigint id PK
        bigint company_id FK
        string name
    }
    BRANCHES {
        bigint id PK
        bigint company_id FK
        bigint venue_id FK
        string name
    }
    RESOURCES {
        bigint id PK
        bigint company_id FK
        bigint branch_id FK
        string name
        smallint capacity "default 2"
    }
    BOOKINGS {
        bigint id PK
        bigint company_id FK
        bigint branch_id FK
        bigint resource_id FK
        string customer_name
        datetime slot_start
        datetime slot_end
        string status "default confirmed"
    }
```

## Keys that matter

| Table | Key | Why |
|---|---|---|
| `bookings` | `unique(resource_id, slot_start)` | The database refuses a second booking for the same slot, even if the row lock were ever skipped |
| `companies` | `unique(api_token)` | One token resolves to exactly one tenant |
| `venues`, `branches`, `resources`, `bookings` | index on `company_id` | Every scoped query filters on it |

Laravel's own `password_reset_tokens` and `sessions` tables exist too; the API
does not use them.
