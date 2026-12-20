# Phase 3: Database design

## 3.1 Decisions (what we merged or dropped, and why)

- `job_measurements` merged into `jobs` (one measurement set per job; separate table adds joins for no gain).
- `breakdown_reports` merged into `maintenance_records` with `kind` = `service` or `breakdown`.
- `notifications` kept minimal (in-app only) and is optional.
- Added `village_distances` because travel time between villages is a stated requirement.
- Added `group_rates` for agreed farmer-group rates.
- Money stored as `NUMERIC(12,2)`, never float. Times stored as `timestamptz` (UTC).

## 3.2 Required PostgreSQL setup

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
```

Needed for the exclusion constraints below. Supabase allows this extension.

## 3.3 Tables

### `users`

Login identity for all roles.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `SERIAL PK` | |
| `name` | `VARCHAR(120) NOT NULL` | |
| `phone` | `VARCHAR(15) UNIQUE NOT NULL` | used as login id |
| `email` | `VARCHAR(160) UNIQUE NULL` | |
| `password_hash` | `VARCHAR(255) NOT NULL` | |
| `role` | `VARCHAR(10) NOT NULL` | CHECK in (`'farmer'`,`'operator'`,`'admin'`) |
| `is_active` | `BOOLEAN DEFAULT true` | |
| `created_at` | `timestamptz DEFAULT now()` | |

### `villages`

`id` PK, `name` `VARCHAR(120) UNIQUE NOT NULL`, `latitude` `NUMERIC(9,6) NOT NULL`, `longitude` `NUMERIC(9,6) NOT NULL`.

### `village_distances`

`from_village_id` FK (`villages.id`), `to_village_id` FK (`villages.id`), `travel_minutes` `INT NOT NULL` CHECK (`>=0`). PK (`from_village_id`, `to_village_id`). Seed symmetric rows. If a pair is missing, fall back to haversine distance at 30 km/h (minimum 10 min).

### `farmers`

`id` PK, `user_id` FK (`users.id`) UNIQUE NOT NULL, `village_id` FK (`villages.id`) NOT NULL, `group_rate_id` FK (`group_rates.id`) NULL, `address_note` `TEXT NULL`, `created_at` `timestamptz DEFAULT now()`.

### `fields`

`id` PK, `farmer_id` FK (`farmers.id`) NOT NULL, `village_id` FK (`villages.id`) NOT NULL, `name` `VARCHAR(120) NOT NULL`, `area_acres` `NUMERIC(8,2) NOT NULL` CHECK (`>0`), `crop_type` `VARCHAR(60) NULL`, `latitude` `NUMERIC(9,6) NULL`, `longitude` `NUMERIC(9,6) NULL`. A farmer has many fields.

### `group_rates`

`id` PK, `name` `VARCHAR(120) NOT NULL`, `discount_percent` `NUMERIC(5,2) NOT NULL` CHECK (`0..100`). Applied to the bill.

### `operators`

`id` PK, `user_id` FK (`users.id`) UNIQUE NOT NULL, `home_village_id` FK (`villages.id`) NOT NULL, `skills` `TEXT[] NOT NULL` (machine type codes the operator can run), `daily_wage` `NUMERIC(12,2) NOT NULL`, `is_available` `BOOLEAN DEFAULT true`.

### `machine_types`

`id` PK, `code` `VARCHAR(40) UNIQUE NOT NULL` (`tractor_rotavator`, `seed_drill`, `combine_harvester`, `straw_reaper`, `small_tool`), `name` `VARCHAR(120) NOT NULL`, `billing_unit` `VARCHAR(10) NOT NULL` CHECK in (`'hour'`,`'acre'`,`'day'`), `rate` `NUMERIC(12,2) NOT NULL`, `deposit` `NUMERIC(12,2) NOT NULL DEFAULT 0`, `service_interval_hours` `INT NULL`, `needs_operator` `BOOLEAN NOT NULL DEFAULT true`, `is_assumed_rate` `BOOLEAN NOT NULL DEFAULT false`.

- Migration `86d722de92b4` adds `is_assumed_rate` (`BOOLEAN NOT NULL DEFAULT false`) and sets `is_assumed_rate = true` for `code = 'straw_reaper'`.
- Rates: tractor 1000/hour, seed drill 900/acre, combine 2000/acre, small tools 300/day with 1000 deposit. Straw reaper rate is not in the problem statement: assumption, set 700/acre, marked with `is_assumed_rate = true` and editable.

### `machines`

`id` PK, `machine_type_id` FK (`machine_types.id`) NOT NULL, `name` `VARCHAR(120) NOT NULL`, `registration` `VARCHAR(60) NULL`, `status` `VARCHAR(20) NOT NULL DEFAULT 'available'` CHECK in (`'available'`,`'maintenance'`,`'broken'`,`'retired'`), `engine_hours` `NUMERIC(10,1) NOT NULL DEFAULT 0`, `last_service_hours` `NUMERIC(10,1) NOT NULL DEFAULT 0`, `home_village_id` FK (`villages.id`) NOT NULL. For small tools, quantity is tracked via individual rows (one row per tool) to keep logic simple.

### `bookings`

`id` PK, `farmer_id` FK (`farmers.id`) NOT NULL, `field_id` FK (`fields.id`) NOT NULL, `machine_type_id` FK (`machine_types.id`) NOT NULL, `requested_start` `timestamptz NOT NULL`, `estimated_duration_minutes` `INT NULL`, `estimated_quantity` `NUMERIC(10,2) NOT NULL` (hours, acres, or days), `priority` `SMALLINT NOT NULL DEFAULT 2` (1 high to 3 low, CHECK `1..3`), `status` `VARCHAR(20) NOT NULL DEFAULT 'requested'` (see **3.5 Booking status lifecycle**), `notes` `TEXT NULL`, `created_at` `timestamptz DEFAULT now()`, `updated_at` `timestamptz DEFAULT now()`.

### `allocations`

`id` PK, `booking_id` FK (`bookings.id`) NOT NULL, `machine_id` FK (`machines.id`) NOT NULL, `operator_id` FK (`operators.id`) NULL, `slot` `tstzrange NOT NULL`, `travel_buffer_minutes` `INT NOT NULL DEFAULT 0`, `score` `NUMERIC(8,2) NULL`, `reason` `TEXT NULL`, `status` `VARCHAR(20) NOT NULL DEFAULT 'active'` CHECK in (`'active'`,`'released'`).

- One active allocation per booking is enforced via a partial unique index (so released historical allocations are preserved):

```sql
CREATE UNIQUE INDEX uq_allocations_active_booking
ON allocations (booking_id) WHERE (status = 'active');
```

- Double-booking prevention (the key constraints):

```sql
ALTER TABLE allocations ADD CONSTRAINT no_machine_overlap
EXCLUDE USING gist (machine_id WITH =, slot WITH &&) WHERE (status = 'active');

ALTER TABLE allocations ADD CONSTRAINT no_operator_overlap
EXCLUDE USING gist (operator_id WITH =, slot WITH &&) WHERE (status = 'active' AND operator_id IS NOT NULL);
```

The slot range includes the travel buffer (`[slot_start - travel_buffer_minutes, slot_end)`), so a machine cannot be sent to a village it cannot reach in time.

- Indexes added in migration `ed66762a527f`: `ix_bookings_status` (`bookings.status`), `ix_allocations_machine_id` (`allocations.machine_id`), `ix_payments_invoice_id` (`payments.invoice_id`).

### `jobs`

`id` PK, `booking_id` FK (`bookings.id`) UNIQUE NOT NULL, `allocation_id` FK (`allocations.id`) NOT NULL, `status` `VARCHAR(20) NOT NULL DEFAULT 'assigned'` CHECK in (`'assigned'`,`'in_progress'`,`'completed'`,`'confirmed'`,`'disputed'`), `started_at` `timestamptz NULL`, `completed_at` `timestamptz NULL`, `start_meter` `NUMERIC(10,1) NULL`, `end_meter` `NUMERIC(10,1) NULL`, `area_acres` `NUMERIC(8,2) NULL`, `hours_worked` `NUMERIC(6,2) NULL` (computed in service as `end_meter - start_meter`), `farmer_confirmed_at` `timestamptz NULL`, `notes` `TEXT NULL`. CHECK (`end_meter IS NULL OR start_meter IS NULL OR end_meter >= start_meter`).

- **Unique booking constraint & reallocation behavior:** `jobs.booking_id` is `UNIQUE`. When a booking is confirmed for the first time, a `jobs` row (`status = 'assigned'`) is created. If that allocation is later released (via breakdown or manual release), the historical `allocations` row stays in `allocations` with `status = 'released'` and the unstarted `jobs` row remains linked to it. When the booking is later reallocated via `POST /allocation/confirm`, the backend reuses that existing unstarted `jobs` row (updating `allocation_id` to the new active allocation and keeping `status = 'assigned'`), rather than inserting a duplicate `jobs` row. Reallocation is rejected (`409 JOB_ALREADY_EXECUTED`) if the existing job is not `'assigned'` or already has execution evidence (`started_at`, `completed_at`, `start_meter`, `end_meter`, `photos`, or `fuel_logs`).

### `job_photos`

`id` PK, `job_id` FK (`jobs.id`) NOT NULL, `url` `TEXT NOT NULL`, `kind` `VARCHAR(20) NOT NULL` CHECK in (`'start'`,`'completion'`), `uploaded_at` `timestamptz DEFAULT now()`.

### `fuel_logs`

`id` PK, `machine_id` FK (`machines.id`) NOT NULL, `job_id` FK (`jobs.id`) NULL, `litres` `NUMERIC(6,2) NOT NULL` CHECK (`>0`), `cost` `NUMERIC(12,2) NULL`, `logged_at` `timestamptz DEFAULT now()`.

### `invoices`

`id` PK, `booking_id` FK (`bookings.id`) UNIQUE NULL, `tool_rental_id` FK (`tool_rentals.id`) UNIQUE NULL, `farmer_id` FK (`farmers.id`) NOT NULL, `quantity` `NUMERIC(10,2) NOT NULL`, `unit` `VARCHAR(20) NOT NULL`, `rate` `NUMERIC(12,2) NOT NULL`, `subtotal` `NUMERIC(12,2) NOT NULL`, `discount` `NUMERIC(12,2) NOT NULL DEFAULT 0`, `extra_charges` `NUMERIC(12,2) NOT NULL DEFAULT 0` (late fee, damage), `total` `NUMERIC(12,2) NOT NULL`, `status` `VARCHAR(20) NOT NULL DEFAULT 'unpaid'` CHECK in (`'unpaid'`,`'partial'`,`'paid'`), `issued_at` `timestamptz DEFAULT now()`. CHECK (`(booking_id IS NOT NULL) <> (tool_rental_id IS NOT NULL)`). No GST column.

### `payments`

`id` PK, `invoice_id` FK (`invoices.id`) NOT NULL, `amount` `NUMERIC(12,2) NOT NULL` CHECK (`>0`), `method` `VARCHAR(10) NOT NULL` CHECK in (`'cash'`,`'upi'`), `reference` `TEXT NULL`, `paid_at` `timestamptz DEFAULT now()`, `recorded_by` FK (`users.id`) NOT NULL. Balance = `invoice.total` minus `SUM(payments.amount)`, computed, never edited by hand. Insert payment and update invoice status in one transaction.

### `tool_rentals`

`id` PK, `farmer_id` FK (`farmers.id`) NOT NULL, `machine_id` FK (`machines.id`) NOT NULL, `issued_at` `timestamptz DEFAULT now()`, `due_at` `timestamptz NOT NULL`, `returned_at` `timestamptz NULL`, `deposit_paid` `NUMERIC(12,2) NOT NULL`, `condition_on_return` `VARCHAR(20) NULL` CHECK in (`'good'`,`'damaged'`), `damage_charge` `NUMERIC(12,2) NOT NULL DEFAULT 0`, `late_fee` `NUMERIC(12,2) NOT NULL DEFAULT 0`, `refund_amount` `NUMERIC(12,2) NULL`. Late fee = whole days late x 300. Refund = deposit minus damage minus late fee, floored at 0. If `damage + late_fee > deposit_paid`, an `invoices` row (`tool_rental_id` set) is created for the extra owed.

### `maintenance_records`

`id` PK, `machine_id` FK (`machines.id`) NOT NULL, `kind` `VARCHAR(20) NOT NULL` CHECK in (`'service'`,`'breakdown'`), `status` `VARCHAR(20) NOT NULL DEFAULT 'open'` CHECK in (`'open'`,`'done'`), `description` `TEXT NOT NULL`, `reported_by` FK (`users.id`) NOT NULL, `started_at` `timestamptz DEFAULT now()`, `ended_at` `timestamptz NULL`, `engine_hours_at` `NUMERIC(10,1) NULL`, `parts_used` `TEXT NULL`, `cost` `NUMERIC(12,2) NULL`. An open record sets machine status to `maintenance` or `broken`.

### `notifications`

`id` PK, `user_id` FK (`users.id`) NOT NULL, `message` `TEXT NOT NULL`, `is_read` `BOOLEAN NOT NULL DEFAULT false`, `created_at` `timestamptz DEFAULT now()`.

## 3.4 ER diagram

```mermaid
erDiagram
    users ||--o| farmers : is
    users ||--o| operators : is
    villages ||--o{ farmers : has
    villages ||--o{ fields : has
    farmers ||--o{ fields : owns
    farmers ||--o{ bookings : requests
    fields ||--o{ bookings : for
    machine_types ||--o{ machines : classifies
    machine_types ||--o{ bookings : requested_type
    bookings ||--o{ allocations : gets
    machines ||--o{ allocations : used_in
    operators ||--o{ allocations : drives
    allocations ||--o{ jobs : executes
    jobs ||--o{ job_photos : has
    machines ||--o{ fuel_logs : consumes
    bookings ||--o| invoices : billed_by
    tool_rentals ||--o| invoices : billed_by
    invoices ||--o{ payments : paid_by
    machines ||--o{ maintenance_records : has
    farmers ||--o{ tool_rentals : takes
    machines ||--o{ tool_rentals : issued
    users ||--o{ notifications : receives
```

## 3.5 Integrity, transactions, and booking status lifecycle

### Booking status lifecycle (`transition_booking`)

Supported booking statuses: `requested`, `allocated`, `in_progress`, `completed`, `billed`, `closed`, `rejected`, `cancelled`.

All booking status transitions go through `transition_booking(db, booking, new_status, actor)` using the allowed-transition map below (any other transition raises `409 INVALID_TRANSITION`):

| Current status | Allowed next statuses | Notes |
| --- | --- | --- |
| `requested` | `allocated`, `rejected`, `cancelled` | Initial status on creation |
| `allocated` | `in_progress`, `cancelled`, `requested` | Moving to `cancelled` or `requested` releases active `allocations` |
| `in_progress` | `completed` | Triggered by job start/complete |
| `completed` | `billed` | Triggered when invoice is generated on job confirm |
| `billed` | `closed` | Triggered when final payment marks invoice `paid` |
| `rejected` | _(terminal)_ | — |
| `cancelled` | _(terminal)_ | — |
| `closed` | _(terminal)_ | — |

### Transactions & math rules

- Allocation creation runs inside one transaction. If a GiST exclusion constraint (`no_machine_overlap`, `no_operator_overlap`) or `uq_allocations_active_booking` fires, catch `IntegrityError`, roll back, and return HTTP `409 SLOT_CONFLICT` with fresh alternatives. Other `IntegrityError`s return `409 INTEGRITY_CONFLICT`.
- Payments: reject overpayment (amount above outstanding balance) inside the same transaction, with the invoice row locked using `SELECT ... FOR UPDATE`.
- Billing math: `subtotal = quantity x rate` where `quantity` is `hours_worked` (for `hour` billing unit) or `area_acres` (for `acre` billing unit, falling back to `estimated_quantity`). Discount from group rate (`subtotal * discount_percent / 100`). Round half-up to 2 decimals.

## 3.6 Migrations

Use Alembic (the SQLAlchemy migration tool). Workflow: change models, then `alembic revision --autogenerate -m "message"`, review the file, then `alembic upgrade head`. Exclusion constraints and the `btree_gist` extension are not autogenerated, so they live in the initial migration (`6a17b0e65594`) via `op.execute(...)`. Analytics indexes (`ed66762a527f`) and `machine_types.is_assumed_rate` (`86d722de92b4`) are in subsequent migrations. Only Miliya creates migrations; Aswin never touches the database schema. In production, run `alembic upgrade head` as part of the deploy step.
