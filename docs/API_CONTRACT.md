# Phase 4: API contract

The contract lives in the repo at `docs/API_CONTRACT.md` (human-readable, this section) and in FastAPI's auto-generated OpenAPI at `/docs` and `/openapi.json` (machine-readable, always matches the code). Miliya owns the contract. Aswin builds against it using a typed client and a temporary mock layer that is removed in Stage C. Any change goes through a pull request touching `docs/API_CONTRACT.md`, followed by a message to the other developer.

## 4.1 Conventions (all endpoints)

- Base path: `/api/v1`. JSON only, `snake_case` field names.
- Auth header: `Authorization: Bearer <access_token>`.
- IDs are integers. Timestamps are ISO-8601 UTC strings (`2026-07-01T05:30:00Z`).
- Money is a string decimal (`"1500.00"`) to avoid float errors.
- List responses: `{ "items": [...], "total": 42 }`. Query params `?limit=20&offset=0`.
- Error shape (always): `{ "detail": "Human readable message", "code": "MACHINE_CODE" }`.
- Status codes: `200` OK, `201` Created, `400` bad request, `401` not logged in, `403` wrong role, `404` not found, `409` conflict (double booking, invalid status change), `422` validation error (FastAPI default).
- Roles: `farmer`, `operator`, `admin`.

## 4.2 Key endpoints with full JSON

### `POST /api/v1/auth/register` (public)

Farmers self-register; operators and admins are created by admin or seed.

```json
// request
{ "name": "Ramesh Patel", "phone": "9876543210", "password": "Passw0rd!", "village_id": 3 }
// 201 response
{ "id": 12, "name": "Ramesh Patel", "phone": "9876543210", "role": "farmer" }
// errors: 409 PHONE_EXISTS, 422 validation
```

Backend: `routers/auth.py`. Frontend: `pages/auth/Register.tsx`.

### `POST /api/v1/auth/login` (public)

```json
// request
{ "phone": "9876543210", "password": "Passw0rd!" }
// 200 response
{ "access_token": "eyJ...", "token_type": "bearer", "user": { "id": 12, "name": "Ramesh Patel", "role": "farmer" } }
// errors: 401 INVALID_CREDENTIALS
```

Frontend: `pages/auth/Login.tsx`.

### `GET /api/v1/auth/me` (any role)

Returns the same user object plus `farmer_id` or `operator_id`.

### `POST /api/v1/fields` (farmer)

```json
{ "name": "North plot", "village_id": 3, "area_acres": "4.50", "crop_type": "soybean" }
// 201
{ "id": 7, "farmer_id": 12, "name": "North plot", "village_id": 3, "area_acres": "4.50", "crop_type": "soybean" }
```

### `POST /api/v1/bookings` (farmer)

```json
// request
{ "field_id": 7, "machine_type_id": 2, "requested_start": "2026-07-02T03:30:00Z", "estimated_quantity": "4.50", "notes": "After rain, soil ready" }
// 201
{ "id": 55, "status": "requested", "priority": 2, "estimated_cost": "4050.00", "machine_type": "Seed Drill" }
// errors: 404 FIELD_NOT_FOUND, 403 NOT_YOUR_FIELD, 422
```

### `POST /api/v1/allocation/suggest` (admin)

```json
// request
{ "booking_id": 55 }
// 200
{
  "booking_id": 55,
  "allocation_status": "suggested",   // suggested | no_resource
  "suggestion": {
    "machine_id": 4, "machine_name": "Seed Drill SD-2",
    "operator_id": 3, "operator_name": "Mohan",
    "slot_start": "2026-07-02T03:30:00Z", "slot_end": "2026-07-02T07:00:00Z",
    "travel_buffer_minutes": 25, "score": 82.5,
    "reason": "Free in slot; 25 min from previous job; operator qualified; highest priority tier"
  },
  "alternatives": [ { "machine_id": 5, "operator_id": 3, "score": 71.0, "reason": "..." } ],
  "rejected": [ { "machine_id": 6, "reason": "Under maintenance" } ]
}
```

### `POST /api/v1/allocation/confirm` (admin)

`{ "booking_id": 55, "machine_id": 4, "operator_id": 3, "slot_start": "...", "slot_end": "..." }` returns `201` with the allocation, or `409 SLOT_CONFLICT` including fresh `alternatives`.

### `POST /api/v1/jobs/{id}/start` (operator)

`{ "start_meter": "1250.5" }` returns the job with `status: in_progress`.

### `POST /api/v1/jobs/{id}/complete` (operator, multipart form for the photo)

fields: `end_meter=1254.0`, `area_acres=4.4`, `diesel_litres=18.5`, `photo=<file>`

Response: job with `hours_worked: "3.50"`, `status: completed`. Errors: `422 METER_DECREASING`, `409 JOB_NOT_IN_PROGRESS`.

### `POST /api/v1/jobs/{id}/confirm` (farmer)

Marks `confirmed`, triggers invoice generation.

### `POST /api/v1/invoices/{id}/payments` (admin)

```json
{ "amount": "2000.00", "method": "upi", "reference": "UPI123456" }
// 201
{ "payment_id": 9, "invoice_id": 31, "total": "4050.00", "paid": "2000.00", "balance": "2050.00", "invoice_status": "partial" }
// errors: 409 OVERPAYMENT
```

## 4.3 Complete endpoint list

| Method | URL | Role | Purpose | Backend file | Frontend consumer |
| --- | --- | --- | --- | --- | --- |
| POST | `/auth/register` | public | Farmer sign-up | `routers/auth.py` | Register |
| POST | `/auth/login` | public | Get JWT | `routers/auth.py` | Login |
| GET | `/auth/me` | any | Current user | `routers/auth.py` | AuthContext |
| GET | `/villages` | any | Village list | `routers/villages.py` | Register, forms |
| GET/POST/PATCH | `/farmers`, `/farmers/{id}` | admin (GET own for farmer) | Manage farmers | `routers/farmers.py` | admin/Farmers |
| GET/POST/PATCH/DELETE | `/fields` | farmer own, admin all | Field CRUD | `routers/fields.py` | farmer/Fields |
| GET | `/machine-types` | any | Catalogue with rates | `routers/machines.py` | farmer/Equipment |
| GET/POST/PATCH | `/machines` | admin (GET any) | Fleet management | `routers/machines.py` | admin/Machines |
| GET/POST/PATCH | `/operators` | admin | Operator management | `routers/operators.py` | admin/Operators |
| POST | `/bookings` | farmer | Create request | `routers/bookings.py` | farmer/NewBooking |
| GET | `/bookings`, `/bookings/{id}` | role-filtered | List and detail | `routers/bookings.py` | Bookings pages |
| PATCH | `/bookings/{id}/cancel` | farmer, admin | Cancel | `routers/bookings.py` | farmer/Bookings |
| PATCH | `/bookings/{id}/reject` | admin | Reject with reason | `routers/bookings.py` | admin/Bookings |
| POST | `/allocation/suggest` | admin | Run engine | `routers/allocation.py` | admin/Allocation |
| POST | `/allocation/confirm` | admin | Commit allocation | `routers/allocation.py` | admin/Allocation |
| GET | `/schedule?from=&to=` | admin | Machine/operator calendar | `routers/allocation.py` | admin/Schedule |
| GET | `/jobs`, `/jobs/{id}` | operator own, admin all, farmer own | Job list and detail | `routers/jobs.py` | operator/Jobs |
| POST | `/jobs/{id}/start`, `/complete`, `/confirm` | operator, operator, farmer | Execution | `routers/jobs.py` | operator/JobDetail |
| POST | `/jobs/{id}/fuel` | operator | Diesel entry | `routers/jobs.py` | operator/JobDetail |
| GET | `/invoices`, `/invoices/{id}` | farmer own, admin all | Bills | `routers/billing.py` | Billing pages |
| POST | `/invoices/{id}/payments` | admin | Record payment | `routers/payments.py` | admin/Billing |
| GET | `/payments` | farmer own, admin all | History | `routers/payments.py` | farmer/Payments |
| POST | `/tool-rentals`, `/tool-rentals/{id}/return` | admin | Issue and return tools | `routers/tools.py` | admin/Tools |
| POST | `/maintenance/breakdown` | operator, admin | Report breakdown | `routers/maintenance.py` | operator/JobDetail |
| POST/PATCH | `/maintenance` | admin | Schedule/close service | `routers/maintenance.py` | admin/Maintenance |
| GET | `/analytics/summary` | admin | Revenue, dues, utilisation KPIs | `routers/analytics.py` | admin/Dashboard |
| GET | `/analytics/revenue-by-machine` | admin | Chart data | `routers/analytics.py` | admin/Dashboard |
| GET | `/analytics/utilisation` | admin | % of time booked per machine | `routers/analytics.py` | admin/Dashboard |
| GET | `/analytics/dues-by-village` | admin | Outstanding per village | `routers/analytics.py` | admin/Dashboard |

### `GET /analytics/summary` shape (so Aswin can chart early)

```json
{ "revenue_total": "184500.00", "outstanding_total": "41200.00", "jobs_completed": 38, "bookings_pending": 6, "running_cost_total": "22400.00" }
```

## 4.4 Frontend development before the backend exists

Aswin works against the contract by writing `src/api/types.ts` from this document and an `src/api/mock/` layer controlled by `VITE_USE_MOCK=true`. Mock data is allowed only during Stages B. In Stage C each screen is switched to the real API and the mock folder is deleted before submission (constraint: no mock data in the final product).
