# Dharti

Dharti is a farm machinery rental platform for farmers, operators, and administrators near Indore, built during a 24-hour hiring hackathon. It covers transparent rate-based machinery rentals (Tractor + Rotavator at Rs 1000/hr, Seed Drill at Rs 900/acre, Combine at Rs 2000/acre, Small Tools at Rs 300/day + Rs 1000 deposit, and Straw Reaper at Rs 700/acre assumed, with no GST), double-booking protection via PostgreSQL exclusion constraints, controlled booking status transitions, ledger-based payment tracking, and deterministic resource allocation.

## Team

- **Aswin** — Frontend (`frontend/`)
- **Miliya** — Backend (`backend/`)
- Shared documentation (`docs/`)

## Tech Stack

- **Frontend:** React, Vite, TypeScript, Tailwind CSS, shadcn/ui, React Router, Axios, Recharts
- **Backend:** FastAPI, SQLAlchemy 2, Alembic, Pydantic v2, JWT (`PyJWT`), `pwdlib[argon2]`, PostgreSQL (Supabase)
- **Testing:** pytest, httpx

## Folder Layout

```text
agri_cult/
├── frontend/          # React + Vite + TypeScript web app (Aswin)
├── backend/           # FastAPI + SQLAlchemy 2 API (Miliya)
│   ├── app/
│   │   ├── core/      # Configuration and database setup
│   │   ├── models/    # SQLAlchemy models
│   │   ├── schemas/   # Pydantic v2 schemas
│   │   ├── routers/   # FastAPI route handlers
│   │   └── services/  # Business logic services
│   ├── tests/         # Automated backend tests
│   └── requirements.txt
├── docs/              # Shared context, API contract, and schema docs
├── .env.example       # Shared environment variable template
├── .gitignore
└── README.md
```

## Setup

_To be added after database and frontend scaffolding are complete._

## Running

_To be added after local development workflows are finalized._

## Deployment

_To be added._

## Demo

_To be added._
