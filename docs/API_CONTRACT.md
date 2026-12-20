# Phase 4: API contract

The contract lives in the repo at `docs/API_CONTRACT.md` (human-readable, this section) and in FastAPI's auto-generated OpenAPI at `/docs` and `/openapi.json` (machine-readable, always matches the code). Miliya owns the contract. Any change goes through a pull request touching `docs/API_CONTRACT.md`, followed by a message to the other developer.

## 4.1 Conventions (all endpoints)

- Base path: `/api/v1`. JSON only, `snake_case` field names.
- Auth header: `Authorization: Bearer <access_token>`.
- IDs are integers. Timestamps are ISO-8601 UTC strings (`2026-07-01T05:30:00Z`).
- Money is a string decimal (`"1500.00"`) to avoid float errors.
- List responses: `{ "items": [...], "total": 42 }`. Query params `?limit=20&offset=0` (`limit` max `100`).
- Roles: `farmer`, `operator`, `admin`.
- Status codes: `200` OK, `201` Created, `204` No Content (`DELETE /fields/{id}`), `400` bad request, `401` not logged in / invalid token, `403` wrong role / not owner, `404` not found, `409` conflict, `413` payload too large, `422` validation error, `502` upstream storage error.

### Error response format

Standard API errors always use:

```json
{
  "detail": "Readable error message",
  "code": "ERROR_CODE"
}
```

HTTP `422` validation errors (via `RequestValidationError` handler) return:

```json
{
  "detail": "password: Field required",
  "code": "VALIDATION_ERROR",
  "errors": [
    {
      "field": "password",
      "message": "Field required"
    }
  ]
}
```

Auth errors returned by `get_current_user` / `require_role`:
- `401 NOT_AUTHENTICATED` (missing or non-Bearer header)
- `401 INVALID_TOKEN` (expired, tampered, malformed, or inactive user)
- `403 FORBIDDEN` (wrong role or non-owner access)

---

## 4.2 Endpoints by domain

### Health

- `GET /api/v1/health` (public) -> `200 { "status": "ok" }`

### Auth (`routers/auth.py`)

#### `POST /api/v1/auth/register` (public)

Farmers self-register (creates `users` + `farmers` rows in one transaction). `POST /farmers` is **not implemented**; farmers always register via this endpoint. Operators are created by admin via `POST /operators`.

```json
// request
{ "name": "Ramesh Patel", "phone": "9876543210", "password": "Passw0rd!", "village_id": 3 }
// 201 response
{ "id": 12, "name": "Ramesh Patel", "phone": "9876543210", "role": "farmer" }
// errors: 409 PHONE_EXISTS, 404 VILLAGE_NOT_FOUND, 422 VALIDATION_ERROR
```

#### `POST /api/v1/auth/login` (public)

```json
// request
{ "phone": "9876543210", "password": "Passw0rd!" }
// 200 response
{ "access_token": "eyJ...", "token_type": "bearer", "user": { "id": 12, "name": "Ramesh Patel", "role": "farmer" } }
// errors: 401 INVALID_CREDENTIALS, 422 VALIDATION_ERROR
```

#### `GET /api/v1/auth/me` (any authenticated role)

Returns the user object plus nullable `farmer_id` and `operator_id` (`null` when the corresponding role profile does not apply):

```json
{ "id": 12, "name": "Ramesh Patel", "role": "farmer", "farmer_id": 5, "operator_id": null }
```

### Villages (`routers/villages.py`)

#### `GET /api/v1/villages` (PUBLIC — no authentication required)

Paginated (`?limit=20&offset=0`).

```json
{
  "items": [
    { "id": 1, "name": "Sanwer", "latitude": "22.976300", "longitude": "75.830400" }
  ],
  "total": 12
}
```

### Farmers (`routers/farmers.py`)

- `POST /farmers` is **not implemented** (farmers self-register via `POST /auth/register`).
- `GET /api/v1/farmers` (admin only): supports `?village_id=`, `?search=` (name or phone), `?limit=20&offset=0`.
- `GET /api/v1/farmers/{farmer_id}` (admin or owning farmer; `403 FORBIDDEN`, `404 FARMER_NOT_FOUND`).
- `PATCH /api/v1/farmers/{farmer_id}` (admin or owning farmer; only admin can update `group_rate_id` -> `403 FORBIDDEN`, `404 GROUP_RATE_NOT_FOUND`, `404 VILLAGE_NOT_FOUND`).

`GET /farmers` item and `GET /farmers/{farmer_id}` response (`group_rate_name` is `null` when `group_rate_id` is `null`):

```json
{
  "id": 5,
  "user_id": 12,
  "name": "Ramesh Patel",
  "phone": "9876543210",
  "village_id": 3,
  "village_name": "Mhow",
  "group_rate_id": 1,
  "group_rate_name": "Village Group A",
  "address_note": "Near temple",
  "created_at": "2026-07-01T05:30:00Z"
}
```

### Fields (`routers/fields.py`)

- `POST /api/v1/fields` (farmer only; `area_acres > 0`; `404 VILLAGE_NOT_FOUND`, `422 VALIDATION_ERROR`).
- `GET /api/v1/fields` (farmer sees own fields; admin sees all; `?limit=20&offset=0`).
- `GET /api/v1/fields/{field_id}` (owning farmer or admin; `403 NOT_YOUR_FIELD`, `404 FIELD_NOT_FOUND`).
- `PATCH /api/v1/fields/{field_id}` (owning farmer or admin; `403 NOT_YOUR_FIELD`, `404 FIELD_NOT_FOUND`, `404 VILLAGE_NOT_FOUND`, `422 VALIDATION_ERROR`).
- `DELETE /api/v1/fields/{field_id}` (owning farmer or admin; returns `204 No Content`; errors: `403 NOT_YOUR_FIELD`, `404 FIELD_NOT_FOUND`, `409 FIELD_IN_USE` if any booking references the field).

`crop_type`, `latitude`, and `longitude` are nullable (`null` when omitted):

```json
// POST /fields request
{ "name": "North plot", "village_id": 3, "area_acres": "4.50", "crop_type": "soybean", "latitude": null, "longitude": null }
// 201 / GET / PATCH response
{ "id": 7, "farmer_id": 5, "name": "North plot", "village_id": 3, "area_acres": "4.50", "crop_type": "soybean", "latitude": null, "longitude": null }
```

### Machine Types & Machines (`routers/machines.py`)

- `GET /api/v1/machine-types` (any authenticated role; `?limit=20&offset=0`):
  - Includes `is_assumed_rate` (`true` only for `straw_reaper`, `false` for all other machine types).

```json
{
  "items": [
    {
      "id": 4,
      "code": "straw_reaper",
      "name": "Straw Reaper (Assumed Rate)",
      "billing_unit": "acre",
      "rate": "700.00",
      "deposit": "0.00",
      "service_interval_hours": 250,
      "needs_operator": true,
      "is_assumed_rate": true
    }
  ],
  "total": 5
}
```

- `GET /api/v1/machines` (admin only; filters `?machine_type_id=`, `?status=`, `?limit=20&offset=0`).
- `GET /api/v1/machines/service-due` (admin only; returns `{ "items": [...], "total": N }` for machines where `engine_hours - last_service_hours >= service_interval_hours`).
- `GET /api/v1/machines/{machine_id}` (admin only; `404 MACHINE_NOT_FOUND`).
- `POST /api/v1/machines` (admin only; `404 MACHINE_TYPE_NOT_FOUND`, `404 VILLAGE_NOT_FOUND`, `422 VALIDATION_ERROR`).
- `PATCH /api/v1/machines/{machine_id}` (admin only; `status` in `available | maintenance | broken | retired`; `404 MACHINE_NOT_FOUND`, `404 MACHINE_TYPE_NOT_FOUND`, `404 VILLAGE_NOT_FOUND`, `422 VALIDATION_ERROR`).
- `DELETE /machines/{machine_id}` is **not implemented**; use `PATCH /machines/{machine_id}` with `"status": "retired"` (or `"maintenance"` / `"broken"`).

Machine response includes computed `service_due`:

```json
{
  "id": 1,
  "machine_type_id": 1,
  "name": "Tractor + Rotavator TR-01",
  "registration": "MP09TR101",
  "status": "available",
  "engine_hours": "260.0",
  "last_service_hours": "100.0",
  "home_village_id": 1,
  "service_due": false
}
```

### Operators (`routers/operators.py`)

- `GET /api/v1/operators` (admin only; optional `?is_available=true|false`, `?limit=20&offset=0`).
- `GET /api/v1/operators/{operator_id}` (admin only; returns `OperatorResponse` including `name` and `phone`; `404 OPERATOR_NOT_FOUND`).
- `POST /api/v1/operators` (admin only; creates `users` (`role="operator"`) + `operators` in one transaction):
  - Errors: `409 PHONE_EXISTS`, `404 VILLAGE_NOT_FOUND`, `400 INVALID_SKILL` (skill code not found in `machine_types.code`), `422 VALIDATION_ERROR` (`password` min 6 chars, `daily_wage >= 0`, etc.).
- `PATCH /api/v1/operators/{operator_id}` (admin only; accepts `name`, `home_village_id`, `skills`, `daily_wage`, `is_available`; `404 OPERATOR_NOT_FOUND`, `404 VILLAGE_NOT_FOUND`, `400 INVALID_SKILL`, `422 VALIDATION_ERROR`).
- `DELETE /operators/{operator_id}` is **not implemented**; toggle `"is_available": false` via `PATCH /operators/{operator_id}` to mark an operator unavailable/on leave.

```json
// POST /operators request
{
  "name": "Mohan Yadav",
  "phone": "9100000001",
  "password": "OpPassw0rd!",
  "home_village_id": 1,
  "skills": ["tractor_rotavator", "seed_drill"],
  "daily_wage": "600.00",
  "is_available": true
}
// 201 / GET / PATCH response
{
  "id": 1,
  "user_id": 2,
  "name": "Mohan Yadav",
  "phone": "9100000001",
  "home_village_id": 1,
  "skills": ["tractor_rotavator", "seed_drill"],
  "daily_wage": "600.00",
  "is_available": true
}
```

### Bookings (`routers/bookings.py`)

**Booking statuses:** `requested`, `allocated`, `in_progress`, `completed`, `billed`, `closed`, `rejected`, `cancelled`.

**Allowed transitions (`transition_booking`):**
- `requested` -> `allocated`, `rejected`, `cancelled`
- `allocated` -> `in_progress`, `cancelled`, `requested` (moving to `cancelled` or `requested` releases active allocations)
- `in_progress` -> `completed`
- `completed` -> `billed`
- `billed` -> `closed`
- `rejected`, `cancelled`, `closed` -> _(terminal; no transitions allowed)_
- Any other transition returns `409 INVALID_TRANSITION`.

**Endpoints:**
- `POST /api/v1/bookings` (farmer only; `priority` defaults to `2`; errors: `404 FIELD_NOT_FOUND`, `403 NOT_YOUR_FIELD`, `404 MACHINE_TYPE_NOT_FOUND`, `422 VALIDATION_ERROR`).
- `GET /api/v1/bookings` (farmer: own; operator: bookings linked to their `active` allocations or executed job history where `job.status != "assigned"`; admin: all):
  - Filters: `?status=`, `?village_id=`, `?from=`, `?to=`, `?limit=20&offset=0` (`limit` max `100`).
- `GET /api/v1/bookings/{booking_id}` (role/ownership checked; `404 BOOKING_NOT_FOUND`, `403 FORBIDDEN`).
- `PATCH /api/v1/bookings/{booking_id}/cancel` (owning farmer or admin; **requires no request body**; allowed from `requested` and `allocated`; `409 INVALID_TRANSITION`, `404 BOOKING_NOT_FOUND`, `403 FORBIDDEN`).
- `PATCH /api/v1/bookings/{booking_id}/reject` (admin only; allowed **only from `requested`**; requires non-blank `reason` which is appended to `booking.notes`; `409 INVALID_TRANSITION`, `404 BOOKING_NOT_FOUND`, `422 VALIDATION_ERROR`).
- `DELETE /bookings/{booking_id}` is **not implemented**; use `PATCH /bookings/{booking_id}/cancel`.

```json
// POST /bookings request
{ "field_id": 7, "machine_type_id": 2, "requested_start": "2026-07-02T03:30:00Z", "estimated_quantity": "4.50", "notes": "After rain, soil ready" }
// 201 response
{ "id": 55, "status": "requested", "priority": 2, "estimated_cost": "4050.00", "machine_type": "Seed Drill" }
```

`GET /bookings` item and `GET /bookings/{booking_id}` response (includes both `machine_type` for backward compatibility and joined display fields `farmer_name`, `field_name`, `village_name`, `machine_type_name`):

```json
{
  "id": 55,
  "farmer_id": 5,
  "farmer_name": "Ramesh Patel",
  "field_id": 7,
  "field_name": "North plot",
  "village_id": 3,
  "village_name": "Mhow",
  "machine_type_id": 2,
  "machine_type": "Seed Drill",
  "machine_type_name": "Seed Drill",
  "requested_start": "2026-07-02T03:30:00Z",
  "estimated_duration_minutes": null,
  "estimated_quantity": "4.50",
  "estimated_cost": "4050.00",
  "priority": 2,
  "status": "requested",
  "notes": "After rain, soil ready",
  "created_at": "2026-07-01T05:30:00Z",
  "updated_at": "2026-07-01T05:30:00Z"
}
```

### Allocation & Schedule (`routers/allocation.py`)

#### `POST /api/v1/allocation/suggest` (admin only, READ-ONLY)

Does **not** insert or update any `allocations` or `jobs` rows. Booking must be in `requested` status (`404 BOOKING_NOT_FOUND`, `409 INVALID_TRANSITION`).

```json
// request
{ "booking_id": 55 }
// 200
{
  "booking_id": 55,
  "allocation_status": "suggested",
  "suggestion": {
    "machine_id": 4,
    "machine_name": "Seed Drill SD-2",
    "operator_id": 3,
    "operator_name": "Mohan",
    "slot_start": "2026-07-02T03:30:00Z",
    "slot_end": "2026-07-02T07:00:00Z",
    "travel_buffer_minutes": 25,
    "score": 82.5,
    "reason": "Free in slot; 25 min travel buffer from 1; operator Mohan qualified"
  },
  "alternatives": [
    {
      "machine_id": 5,
      "machine_name": "Seed Drill SD-3",
      "operator_id": 3,
      "operator_name": "Mohan",
      "slot_start": "2026-07-02T03:30:00Z",
      "slot_end": "2026-07-02T07:00:00Z",
      "travel_buffer_minutes": 35,
      "score": 71.0,
      "reason": "Free in slot; 35 min travel buffer from 2; operator Mohan qualified"
    }
  ],
  "rejected": [
    { "machine_id": 6, "machine_name": "Seed Drill SD-4", "reason": "Under maintenance" }
  ]
}
```

#### `POST /api/v1/allocation/suggest-batch` (admin only, READ-ONLY)

Processes all `requested` bookings on the given IST date in fair order without colliding within the batch and **without persisting** any allocations or jobs.

```json
// request
{ "date": "2026-07-02" }
// 200
{ "date": "2026-07-02", "items": [ /* AllocationSuggestResponse[] */ ], "total": 12 }
```

#### `POST /api/v1/allocation/confirm` (admin only)

Atomically inserts an `active` allocation (with travel buffer in `slot`), transitions booking `requested -> allocated`, and creates a `jobs` row (`status = "assigned"`) — or reuses an existing unstarted `assigned` job if the booking was previously released. Returns `201` (does **not** include `machine_name` or `operator_name`; `score` and `reason` are nullable):

```json
// request
{ "booking_id": 55, "machine_id": 4, "operator_id": 3, "slot_start": "2026-07-02T03:30:00Z", "slot_end": "2026-07-02T07:00:00Z" }
// 201 response
{
  "id": 106,
  "booking_id": 55,
  "machine_id": 4,
  "operator_id": 3,
  "slot_start": "2026-07-02T03:05:00Z",
  "slot_end": "2026-07-02T07:00:00Z",
  "travel_buffer_minutes": 25,
  "score": null,
  "reason": "Confirmed by admin",
  "status": "active",
  "job_id": 45
}
```

Errors on `POST /allocation/confirm`:
- `400 INVALID_SLOT` (`slot_end <= slot_start`)
- `400 MACHINE_TYPE_MISMATCH`
- `400 OPERATOR_REQUIRED` (when `needs_operator` is `true` and `operator_id` is `null`)
- `404 BOOKING_NOT_FOUND`, `404 MACHINE_NOT_FOUND`, `404 OPERATOR_NOT_FOUND`
- `409 INVALID_TRANSITION` (booking not in `requested` status)
- `409 MACHINE_UNAVAILABLE`, `409 OPERATOR_UNAVAILABLE`
- `409 JOB_ALREADY_EXECUTED` (existing job for booking is not `assigned` or has execution evidence)
- `409 ALLOCATION_ALREADY_ACTIVE`
- `409 SLOT_CONFLICT` (with `"alternatives": [...]` when exclusion or active-booking constraint fires)
- `409 INTEGRITY_CONFLICT` (other DB integrity errors)

#### `POST /api/v1/allocation/{allocation_id}/release` (admin only)

Releases an `active` allocation (preserving the row with `status = "released"` for audit history) and transitions the booking `allocated -> requested`.

```json
// 200 response
{ "id": 106, "booking_id": 55, "status": "released", "booking_status": "requested" }
// errors: 404 ALLOCATION_NOT_FOUND, 409 ALLOCATION_NOT_ACTIVE, 409 INVALID_TRANSITION
```

#### `GET /api/v1/allocation/explain/{booking_id}` (admin only)

Returns `allocation_id` and `stored_reason` **only** when the booking currently has an `active` allocation (`null` otherwise, even if historical `released` allocations exist), along with the computed `rejected` list (`404 BOOKING_NOT_FOUND`).

```json
{
  "booking_id": 55,
  "booking_status": "requested",
  "allocation_id": null,
  "stored_reason": null,
  "rejected": [
    { "machine_id": 6, "machine_name": "Seed Drill SD-4", "reason": "Under maintenance" }
  ]
}
```

#### `GET /api/v1/schedule?from=&to=` (admin only)

Required query params: `from` and `to` (ISO-8601 UTC). **`machine_id` and `operator_id` query filters are NOT supported.**

```json
{
  "items": [
    {
      "allocation_id": 106,
      "booking_id": 55,
      "machine_id": 4,
      "machine_name": "Seed Drill SD-2",
      "operator_id": 3,
      "operator_name": "Mohan",
      "farmer_name": "Ramesh Patel",
      "village_name": "Mhow",
      "slot_start": "2026-07-02T03:05:00Z",
      "slot_end": "2026-07-02T07:00:00Z",
      "travel_buffer_minutes": 25,
      "status": "active",
      "booking_status": "allocated"
    }
  ],
  "total": 1
}
```

### Jobs (`routers/jobs.py`)

- `GET /api/v1/jobs` (farmer: own; admin: all; operator: own via `allocation.operator_id`, excluding stale `assigned` jobs on `released` allocations while preserving executed job history; `?status=`, `?limit=20&offset=0`).
- `GET /api/v1/jobs/{job_id}` (role/ownership checked; returns `409 ALLOCATION_NOT_ACTIVE` for operator if `job.status == "assigned"` on a `released` allocation; `404 JOB_NOT_FOUND`, `403 FORBIDDEN`).
- `POST /api/v1/jobs/{job_id}/start` (assigned operator only): `{ "start_meter": "1250.5" }` -> `200` `JobResponse` with `status: "in_progress"`; errors: `403 FORBIDDEN`, `409 ALLOCATION_NOT_ACTIVE`, `409 INVALID_JOB_STATUS`, `409 INVALID_TRANSITION`.
- `POST /api/v1/jobs/{job_id}/complete` (assigned operator only, `multipart/form-data`):
  - Required fields: `end_meter`, `photo` (image file <= 5 MB).
  - Optional fields: `area_acres`, `diesel_litres`. (`notes` input is **not** accepted.)
  - Returns `200` `JobResponse` with `status: "completed"`.
  - Errors: `403 FORBIDDEN`, `409 ALLOCATION_NOT_ACTIVE`, `409 JOB_NOT_IN_PROGRESS`, `422 METER_DECREASING`, `422 INVALID_AREA`, `422 INVALID_FUEL`, `422 VALIDATION_ERROR`, `400 INVALID_FILE_TYPE`, `400 EMPTY_FILE`, `413 FILE_TOO_LARGE`, `502 STORAGE_UPLOAD_FAILED`.
- `POST /api/v1/jobs/{job_id}/confirm` (booking farmer only): marks job `confirmed`, generates invoice idempotently, transitions booking `completed -> billed`, and returns `200` `JobResponse` (does **not** return `invoice_id`). Repeated confirmation returns `409 JOB_NOT_COMPLETED`. Errors: `403 FORBIDDEN`, `409 JOB_NOT_COMPLETED`, `400 MISSING_MEASUREMENT`.
- `POST /api/v1/jobs/{job_id}/fuel` (assigned operator only): `{ "litres": "12.50", "cost": "1150.00" }` (`cost` optional) -> `201`; errors: `403 FORBIDDEN`, `409 ALLOCATION_NOT_ACTIVE`, `422 VALIDATION_ERROR`.

`JobResponse` shape (returned by `GET /jobs`, `GET /jobs/{id}`, `start`, `complete`, and `confirm`, always reflecting the current linked `allocation`):

```json
{
  "id": 45,
  "booking_id": 55,
  "allocation_id": 106,
  "allocation_status": "active",
  "machine_id": 4,
  "machine_name": "Seed Drill SD-2",
  "operator_id": 3,
  "operator_name": "Mohan",
  "farmer_id": 5,
  "farmer_name": "Ramesh Patel",
  "field_id": 7,
  "field_name": "North plot",
  "village_id": 3,
  "village_name": "Mhow",
  "scheduled_start": "2026-07-02T03:05:00Z",
  "status": "assigned",
  "started_at": null,
  "completed_at": null,
  "start_meter": null,
  "end_meter": null,
  "area_acres": null,
  "hours_worked": null,
  "farmer_confirmed_at": null,
  "notes": null,
  "photos": [],
  "fuel_logs": []
}
```

**Breakdown recovery & reallocation rules:**
- Operator access follows the current allocation (`Allocation.operator_id`). Once a job is reallocated to a new operator, the previous operator gets `403 FORBIDDEN`.
- Jobs with `status != "assigned"` or existing execution evidence (`started_at`, `completed_at`, `start_meter`, `end_meter`, `photos`, `fuel_logs`) cannot be overwritten by reallocation (`409 JOB_ALREADY_EXECUTED`).

### Billing & Payments (`routers/billing.py`, `routers/payments.py`)

- `GET /api/v1/invoices` (farmer own, admin all; filters: `?status=`, `?limit=20&offset=0`, `limit` max `100`; `farmer_id` filter is **not supported**). Returns `InvoiceSummaryOut` (omits nested `payments` array; includes `farmer_name`, `machine_type_name`, `paid`, `balance`).
- `GET /api/v1/invoices/{invoice_id}` (owning farmer or admin; returns `InvoiceDetailOut` including `farmer_name`, `machine_type_name`, `paid`, `balance`, and nested `payments` with `recorded_by_name`; `404 INVOICE_NOT_FOUND`, `403 FORBIDDEN`).
- `POST /api/v1/invoices/{invoice_id}/payments` (admin only; `method` must be `"cash"` or `"upi"`):
  ```json
  // request
  { "amount": "2000.00", "method": "upi", "reference": "UPI123456" }
  // 201 response
  { "payment_id": 9, "invoice_id": 31, "total": "4050.00", "paid": "2000.00", "balance": "2050.00", "invoice_status": "partial" }
  // errors: 404 INVOICE_NOT_FOUND, 409 OVERPAYMENT, 422 VALIDATION_ERROR
  ```
- `GET /api/v1/payments` (farmer own, admin all; filters: `?village_id=`, `?limit=20&offset=0`, `limit` max `100`; `farmer_id` and `invoice_id` filters are **not supported**). Each item includes `recorded_by` and `recorded_by_name`.

`InvoiceSummaryOut` / `InvoiceDetailOut` example:

```json
{
  "id": 31,
  "booking_id": 55,
  "tool_rental_id": null,
  "farmer_id": 5,
  "farmer_name": "Ramesh Patel",
  "machine_type_name": "Seed Drill",
  "quantity": "4.50",
  "unit": "acre",
  "rate": "900.00",
  "subtotal": "4050.00",
  "discount": "0.00",
  "extra_charges": "0.00",
  "total": "4050.00",
  "paid": "2000.00",
  "balance": "2050.00",
  "status": "partial",
  "issued_at": "2026-07-02T08:00:00Z",
  "payments": [
    {
      "id": 9,
      "invoice_id": 31,
      "amount": "2000.00",
      "method": "upi",
      "reference": "UPI123456",
      "paid_at": "2026-07-02T09:00:00Z",
      "recorded_by": 1,
      "recorded_by_name": "Dharti Admin"
    }
  ]
}
```

### Maintenance (`routers/maintenance.py`)

- `POST /api/v1/maintenance/breakdown` (admin, or operator **only** for a machine on their own active `assigned`/`in_progress` job — otherwise `403 FORBIDDEN`):
  ```json
  // request
  { "machine_id": 4, "description": "Hydraulic hose burst" }
  // 201 response
  {
    "record": {
      "id": 12,
      "machine_id": 4,
      "machine_name": "Seed Drill SD-2",
      "kind": "breakdown",
      "status": "open",
      "description": "Hydraulic hose burst",
      "reported_by": 3,
      "started_at": "2026-07-02T04:00:00Z",
      "ended_at": null,
      "engine_hours_at": "120.0",
      "parts_used": null,
      "cost": null
    },
    "machine_status": "broken",
    "affected_bookings": [
      { "booking_id": 55, "allocation_id": 106, "farmer_id": 5, "status": "requested" }
    ]
  }
  // errors: 403 FORBIDDEN, 404 MACHINE_NOT_FOUND, 422 VALIDATION_ERROR
  ```
  Releases active future allocations (`slot.upper > now`), returns affected `allocated` bookings to `requested`, and creates notifications for affected farmers and active admins.
- `POST /api/v1/maintenance` (admin only): `{ "machine_id": 4, "kind": "service", "description": "..." }` (`kind` in `"service" | "breakdown"`) -> `201` `MaintenanceRecordOut` (`404 MACHINE_NOT_FOUND`, `422 VALIDATION_ERROR`).
- `PATCH /api/v1/maintenance/{record_id}/complete` (admin only): `{ "parts_used": "...", "cost": "1800.00", "engine_hours_at": "300.0" }` (all optional) -> `200` `MaintenanceRecordOut`, sets machine `available` and updates `last_service_hours` for `service` records. Errors: `404 MAINTENANCE_NOT_FOUND`, `409 MAINTENANCE_ALREADY_DONE`, `422 VALIDATION_ERROR`.
- `GET /api/v1/maintenance` (admin only; `?status=`, `?machine_id=`, `?limit=20&offset=0`). Returns `PaginatedResponse[MaintenanceRecordOut]` (includes `machine_name`).

### Tool Rentals (`routers/tools.py`)

- `POST /api/v1/tool-rentals` (admin only): `{ "farmer_id": 5, "machine_id": 20, "due_at": "2026-07-05T05:30:00Z", "deposit_paid": "1000.00" }` (`deposit_paid` defaults to `"1000.00"`) -> `201` `ToolRentalResponse`. Errors: `404 FARMER_NOT_FOUND`, `404 MACHINE_NOT_FOUND`, `400 NOT_A_SMALL_TOOL`, `409 MACHINE_UNAVAILABLE`, `409 TOOL_ALREADY_RENTED`, `422 VALIDATION_ERROR`.
- `POST /api/v1/tool-rentals/{rental_id}/return` (admin only): `{ "condition_on_return": "good|damaged", "damage_charge": "0.00", "returned_at": "..." }` -> `200` `ToolRentalResponse` (computes `late_fee`, `refund_amount`, `extra_owed`, and `invoice_id` if extra owed > 0). Errors: `404 TOOL_RENTAL_NOT_FOUND`, `409 ALREADY_RETURNED`, `422 VALIDATION_ERROR`.
- `GET /api/v1/tool-rentals` (admin only; `?overdue=true|false`, `?limit=20&offset=0`).

`ToolRentalResponse` includes `farmer_name`, `machine_name`, `extra_owed`, and `invoice_id` (`null` unless extra is owed beyond deposit).

### Notifications (`routers/notifications.py`)

- `GET /api/v1/notifications` (any authenticated role; returns own notifications; `?unread_only=true|false`, `?limit=20&offset=0`).
- `PATCH /api/v1/notifications/{notification_id}/read` (any authenticated role; own only; `404 NOTIFICATION_NOT_FOUND`, `403 FORBIDDEN`).

### Analytics (`routers/analytics.py`, all admin-only, money/hours/percentages serialized as Decimal strings)

**Date filtering rules:**
- **Only** `GET /api/v1/analytics/utilisation` accepts `from` and `to` (both optional ISO-8601 UTC datetimes; default `to = now(UTC)`, `from = to - 30 days`; `400 INVALID_DATE_RANGE` when `to <= from`).
- `GET /api/v1/analytics/revenue-trend` accepts `group=day|week` (default `"day"`, `422 VALIDATION_ERROR` otherwise), **not** `from`/`to`.
- All other analytics endpoints (`/summary`, `/revenue-by-machine`, `/dues-by-village`, `/operator-payments`) accept **no query parameters** (`from`/`to` date filters are unsupported) and return all-time aggregates.

#### `GET /api/v1/analytics/summary`

```json
{
  "revenue_total": "184500.00",
  "billed_total": "225700.00",
  "outstanding_total": "41200.00",
  "jobs_completed": 38,
  "bookings_pending": 6,
  "running_cost_total": "22400.00",
  "cash_total": "90000.00",
  "upi_total": "94500.00"
}
```

- `revenue_total`: `SUM(payments.amount)` (all recorded payments).
- `billed_total`: `SUM(invoices.total)` (all invoices).
- `outstanding_total`: `billed_total - revenue_total` (unpaid invoice balances).
- `jobs_completed`: `COUNT(jobs.id)` where `jobs.status IN ('completed', 'confirmed')`.
- `bookings_pending`: `COUNT(bookings.id)` where `bookings.status = 'requested'`.
- `cash_total`, `upi_total`: `SUM(payments.amount)` grouped by `method = 'cash'` / `'upi'`.
- `running_cost_total`: `SUM(fuel_logs.cost) + SUM(maintenance_records.cost) + SUM(operators.daily_wage)` across `jobs` with `status IN ('completed', 'confirmed')`. *(Note: operator wages are summed once per qualifying job, so multiple qualifying jobs by the same operator on the same day count `daily_wage` multiple times.)*

#### `GET /api/v1/analytics/revenue-by-machine`

```json
{
  "items": [
    {
      "machine_id": 1,
      "machine_name": "Tractor + Rotavator TR-01",
      "revenue": "3000.00",
      "jobs": 1,
      "hours": "4.00"
    }
  ]
}
```

- `revenue`: `SUM(payments.amount)` via `active` allocations (`Allocation -> Booking -> Invoice -> Payment`).
- `jobs`, `hours`: `COUNT(jobs.id)` and `SUM(jobs.hours_worked)` where `jobs.status IN ('completed', 'confirmed')`.

#### `GET /api/v1/analytics/utilisation?from=&to=`

```json
{
  "items": [
    {
      "machine_id": 1,
      "machine_name": "Tractor + Rotavator TR-01",
      "booked_hours": "4.00",
      "available_hours": "720.00",
      "utilisation_percent": "0.56"
    }
  ]
}
```

- `booked_hours`: sum of `active` allocation `slot` durations clamped to `[from, to)`.
- `available_hours`: `(to - from)` in hours.
- `utilisation_percent`: `(booked_hours / available_hours) * 100`.

#### `GET /api/v1/analytics/dues-by-village`

```json
{
  "items": [
    {
      "village_id": 1,
      "village_name": "Sanwer",
      "outstanding": "1000.00",
      "farmers_count": 1
    }
  ]
}
```

- Returns villages with `SUM(invoices.total) - SUM(payments.amount) > 0`; `farmers_count` is distinct billed farmers in that village.

#### `GET /api/v1/analytics/revenue-trend?group=day|week`

```json
{
  "group": "day",
  "items": [
    { "period": "2027-08-02T00:00:00Z", "revenue": "3000.00" }
  ]
}
```

- Buckets `payments.paid_at` using PostgreSQL `date_trunc(group, paid_at)` in **UTC**.
- **Timezone note:** Payments recorded at or after `18:30 UTC` fall on the next calendar day in IST (`UTC+05:30`), but remain grouped under their **UTC** date/week bucket.

#### `GET /api/v1/analytics/operator-payments`

```json
{
  "items": [
    {
      "operator_id": 1,
      "operator_name": "Mohan Yadav",
      "jobs": 2,
      "hours": "6.00",
      "daily_wage": "600.00",
      "estimated_pay": "1200.00"
    }
  ]
}
```

- `jobs`, `hours`: `COUNT(jobs.id)` and `SUM(jobs.hours_worked)` where `jobs.status IN ('completed', 'confirmed')`.
- `estimated_pay`: `jobs * daily_wage` — a simplified job-based cost estimate rather than actual daily payroll (multiple qualifying jobs performed by an operator on the same day count `daily_wage` multiple times, matching `running_cost_total`).

---

## 4.3 Complete endpoint inventory

| Method | URL | Role | Purpose | Backend file |
| --- | --- | --- | --- | --- |
| GET | `/health` | public | Health check | `main.py` |
| POST | `/auth/register` | public | Farmer sign-up | `routers/auth.py` |
| POST | `/auth/login` | public | Get JWT | `routers/auth.py` |
| GET | `/auth/me` | any | Current user + profile IDs | `routers/auth.py` |
| GET | `/villages` | public | Village list | `routers/villages.py` |
| GET | `/farmers`, `/farmers/{farmer_id}` | admin (GET own for farmer) | List / detail farmers | `routers/farmers.py` |
| PATCH | `/farmers/{farmer_id}` | admin, farmer own | Update farmer | `routers/farmers.py` |
| POST | `/fields` | farmer | Create field | `routers/fields.py` |
| GET | `/fields`, `/fields/{field_id}` | farmer own, admin all | List / detail fields | `routers/fields.py` |
| PATCH/DELETE | `/fields/{field_id}` | farmer own, admin all | Update / delete field | `routers/fields.py` |
| GET | `/machine-types` | any | Catalogue with rates | `routers/machines.py` |
| GET | `/machines`, `/machines/service-due`, `/machines/{machine_id}` | admin | Fleet list, due list, detail | `routers/machines.py` |
| POST/PATCH | `/machines`, `/machines/{machine_id}` | admin | Fleet create / update | `routers/machines.py` |
| GET | `/operators`, `/operators/{operator_id}` | admin | Operator list / detail | `routers/operators.py` |
| POST/PATCH | `/operators`, `/operators/{operator_id}` | admin | Operator create / update | `routers/operators.py` |
| POST | `/bookings` | farmer | Create request | `routers/bookings.py` |
| GET | `/bookings`, `/bookings/{booking_id}` | role-filtered | List and detail | `routers/bookings.py` |
| PATCH | `/bookings/{booking_id}/cancel` | farmer own, admin | Cancel | `routers/bookings.py` |
| PATCH | `/bookings/{booking_id}/reject` | admin | Reject with reason | `routers/bookings.py` |
| POST | `/allocation/suggest` | admin | Read-only engine suggest | `routers/allocation.py` |
| POST | `/allocation/suggest-batch` | admin | Read-only batch suggest | `routers/allocation.py` |
| POST | `/allocation/confirm` | admin | Commit allocation + job | `routers/allocation.py` |
| POST | `/allocation/{allocation_id}/release` | admin | Release allocation | `routers/allocation.py` |
| GET | `/allocation/explain/{booking_id}` | admin | Explain active/rejected | `routers/allocation.py` |
| GET | `/schedule?from=&to=` | admin | Allocation timeline | `routers/allocation.py` |
| GET | `/jobs`, `/jobs/{job_id}` | operator own (active/history), admin all, farmer own | Job list and detail | `routers/jobs.py` |
| POST | `/jobs/{job_id}/start`, `/complete`, `/confirm` | operator, operator, farmer | Execution & confirmation | `routers/jobs.py` |
| POST | `/jobs/{job_id}/fuel` | operator | Diesel entry | `routers/jobs.py` |
| GET | `/invoices`, `/invoices/{invoice_id}` | farmer own, admin all | Bills with paid & balance | `routers/billing.py` |
| POST | `/invoices/{invoice_id}/payments` | admin | Record payment | `routers/payments.py` |
| GET | `/payments` | farmer own, admin all | Payment history | `routers/payments.py` |
| GET/POST | `/tool-rentals` | admin | List / issue small tools | `routers/tools.py` |
| POST | `/tool-rentals/{rental_id}/return` | admin | Return tool & compute refund | `routers/tools.py` |
| POST | `/maintenance/breakdown` | operator, admin | Report breakdown & cascade | `routers/maintenance.py` |
| GET/POST | `/maintenance` | admin | List / schedule maintenance | `routers/maintenance.py` |
| PATCH | `/maintenance/{record_id}/complete` | admin | Close maintenance record | `routers/maintenance.py` |
| GET | `/notifications` | any | List own notifications | `routers/notifications.py` |
| PATCH | `/notifications/{notification_id}/read` | any | Mark notification read | `routers/notifications.py` |
| GET | `/analytics/summary` | admin | Revenue, dues, cost KPIs | `routers/analytics.py` |
| GET | `/analytics/revenue-by-machine` | admin | Machine revenue/hours | `routers/analytics.py` |
| GET | `/analytics/utilisation` | admin | % of time booked | `routers/analytics.py` |
| GET | `/analytics/dues-by-village` | admin | Outstanding per village | `routers/analytics.py` |
| GET | `/analytics/revenue-trend` | admin | Daily/weekly revenue | `routers/analytics.py` |
| GET | `/analytics/operator-payments` | admin | Operator jobs & wages | `routers/analytics.py` |
