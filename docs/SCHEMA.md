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

`id` PK, `name` UNIQUE, `latitude` `NUMERIC(9,6)`, `longitude` `NUMERIC(9,6)`.

### `village_distances`

`from_village_id` FK, `to_village_id` FK, `travel_minutes` `INT` CHECK (`>=0`). PK (`from`, `to`). Seed symmetric rows. If a pair is missing, fall back to haversine distance at 30 km/h.

### `farmers`

`id` PK, `user_id` FK UNIQUE, `village_id` FK, `group_rate_id` FK NULL, `address_note` `TEXT`, `created_at`.

### `fields`

`id` PK, `farmer_id` FK, `village_id` FK, `name`, `area_acres` `NUMERIC(8,2)` CHECK (`>0`), `crop_type` `VARCHAR(60)`, `latitude`/`longitude` NULL. A farmer has many fields.

### `group_rates`

`id` PK, `name`, `discount_percent` `NUMERIC(5,2)` CHECK (`0..100`). Applied to the bill.

### `operators`

`id` PK, `user_id` FK UNIQUE, `home_village_id` FK, `skills` `TEXT[]` (machine type codes the operator can run), `daily_wage` `NUMERIC(10,2)`, `is_available` `BOOLEAN DEFAULT true`.

### `machine_types`

`id` PK, `code` UNIQUE (`tractor_rotavator`, `seed_drill`, `combine_harvester`, `straw_reaper`, `small_tool`), `name`, `billing_unit` CHECK in (`'hour'`,`'acre'`,`'day'`), `rate` `NUMERIC(10,2)`, `deposit` `NUMERIC(10,2) DEFAULT 0`, `service_interval_hours` `INT NULL`, `needs_operator`.

Rates: tractor 1000/hour, seed drill 900/acre, combine 2000/acre, small tools 300/day with 1000 deposit. Straw reaper rate is not in the problem statement: assumption, set 700/acre, mark clearly as assumed and make it editable.

### `machines`

`id` PK, `machine_type_id` FK, `name`/`registration`, `status` CHECK in (`'available'`,`'maintenance'`,`'broken'`,`'retired'`), `engine_hours` `NUMERIC(10,1)`, `last_service_hours` `NUMERIC(10,1)`, `home_village_id` FK. For small tools, quantity is tracked via individual rows (one row per tool) to keep logic simple.

### `bookings`

`id` PK, `farmer_id` FK, `field_id` FK, `machine_type_id` FK, `requested_start` `timestamptz`, `estimated_duration_minutes` `INT`, `estimated_quantity` `NUMERIC` (hours or acres), `priority` `SMALLINT DEFAULT 2` (1 high to 3 low), `status` (see 2.4), `notes`, `created_at`, `updated_at`.

### `allocations`

`id` PK, `booking_id` FK UNIQUE (one active allocation per booking), `machine_id` FK, `operator_id` FK NULL, `slot` `tstzrange NOT NULL`, `travel_buffer_minutes` `INT`, `score` `NUMERIC`, `reason` `TEXT`, `status` CHECK in (`'active'`,`'released'`).

Double-booking prevention (the key constraints):

```sql
ALTER TABLE allocations ADD CONSTRAINT no_machine_overlap
EXCLUDE USING gist (machine_id WITH =, slot WITH &&) WHERE (status = 'active');

ALTER TABLE allocations ADD CONSTRAINT no_operator_overlap
EXCLUDE USING gist (operator_id WITH =, slot WITH &&) WHERE (status = 'active' AND operator_id IS NOT NULL);
```

The slot range includes the travel buffer, so a machine cannot be sent to a village it cannot reach in time.

### `jobs`

`id` PK, `booking_id` FK UNIQUE, `allocation_id` FK, `status` CHECK in (`'assigned'`,`'in_progress'`,`'completed'`,`'confirmed'`,`'disputed'`), `started_at`, `completed_at`, `start_meter` `NUMERIC(10,1)`, `end_meter` `NUMERIC(10,1)`, `area_acres` `NUMERIC(8,2)`, `hours_worked` `NUMERIC(6,2)` (computed in service), `farmer_confirmed_at`, `notes`. CHECK (`end_meter >= start_meter`).

### `job_photos`

`id` PK, `job_id` FK, `url` `TEXT`, `kind` (`'start'`,`'completion'`), `uploaded_at`.

### `fuel_logs`

`id` PK, `machine_id` FK, `job_id` FK NULL, `litres` `NUMERIC(6,2)` CHECK (`>0`), `cost` `NUMERIC(10,2) NULL`, `logged_at`.

### `invoices`

`id` PK, `booking_id` FK UNIQUE (or `tool_rental_id`), `farmer_id` FK, `quantity` `NUMERIC`, `unit`, `rate` `NUMERIC`, `subtotal`, `discount`, `extra_charges` (late fee, damage), `total`, `status` (`'unpaid'`,`'partial'`,`'paid'`), `issued_at`. No GST column.

### `payments`

`id` PK, `invoice_id` FK, `amount` `NUMERIC(12,2)` CHECK (`>0`), `method` CHECK in (`'cash'`,`'upi'`), `reference` `TEXT NULL`, `paid_at`, `recorded_by` FK `users`. Balance = `invoice.total` minus `SUM(payments.amount)`, computed, never edited by hand. Insert payment and update invoice status in one transaction.

### `tool_rentals`

`id` PK, `farmer_id` FK, `machine_id` FK, `issued_at`, `due_at`, `returned_at` NULL, `deposit_paid`, `condition_on_return` (`'good'`,`'damaged'`), `damage_charge` DEFAULT 0, `late_fee`, `refund_amount`. Late fee = days late x 300. Refund = deposit minus damage minus late fee, floored at 0.

### `maintenance_records`

`id` PK, `machine_id` FK, `kind` (`'service'`,`'breakdown'`), `status` (`'open'`,`'done'`), `description`, `reported_by` FK `users`, `started_at`, `ended_at` NULL, `engine_hours_at` `NUMERIC`, `parts_used` `TEXT`, `cost` `NUMERIC`. An open record sets machine status to `maintenance` or `broken`.

### `notifications` (optional)

`id` PK, `user_id` FK, `message`, `is_read`, `created_at`.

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
    bookings ||--o| allocations : gets
    machines ||--o{ allocations : used_in
    operators ||--o{ allocations : drives
    allocations ||--o| jobs : executes
    jobs ||--o{ job_photos : has
    machines ||--o{ fuel_logs : consumes
    bookings ||--o| invoices : billed_by
    invoices ||--o{ payments : paid_by
    machines ||--o{ maintenance_records : has
    farmers ||--o{ tool_rentals : takes
    machines ||--o{ tool_rentals : issued
```

## 3.5 Integrity, transactions and status rules

- Allocation creation runs inside one transaction. If the exclusion constraint fires, catch `IntegrityError`, roll back, and return HTTP 409 with alternatives. This makes two simultaneous requests safe: one wins, one gets 409.
- Booking status transitions only via `transition_booking(booking, new_status)` with an allowed-transitions map.
- Payments: reject overpayment (amount above outstanding balance) inside the same transaction, with the invoice row locked using `SELECT ... FOR UPDATE`.
- Billing math: `subtotal = quantity x rate` where `quantity` is `hours_worked` (tractor) or `area_acres` (seed drill, combine, reaper). Discount from group rate. Round half-up to 2 decimals.

## 3.6 Migrations

Use Alembic (the SQLAlchemy migration tool). Workflow: change models, then `alembic revision --autogenerate -m "message"`, review the file, then `alembic upgrade head`. Exclusion constraints and the extension are not autogenerated, so they go into the first migration via `op.execute(...)`. Only Miliya creates migrations; Aswin never touches the database schema. In production, run `alembic upgrade head` as part of the deploy step.
