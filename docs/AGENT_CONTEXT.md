# Agent Context

## PROJECT CONTEXT

CONTEXT: Dharti, a 24-hour hiring hackathon app for two developers. Farm machinery rental near Indore. Roles: farmer, operator, admin.
Rates: Tractor+Rotavator Rs1000/hr; Seed Drill Rs900/acre; Combine Rs2000/acre; Small Tools Rs300/day + Rs1000 deposit; Straw Reaper Rs700/acre (ASSUMED). No GST.
Layout: frontend/ (React, Vite, TS, Tailwind, shadcn/ui, React Router, Axios, Recharts; owner Aswin), backend/ (FastAPI, SQLAlchemy 2, Alembic, Pydantic v2, JWT, Supabase Postgres; owner Miliya), docs/ (shared).
Source of truth: docs/API_CONTRACT.md, docs/SCHEMA.md. Never change silently. Full context: docs/AGENT_CONTEXT.md.
Rules: money = Decimal/NUMERIC; timestamps UTC; Postgres exclusion constraints block double booking; booking status changes only via transition_booking(); payments are a ledger (balance = total - sum(payments)); allocation is deterministic (hard constraints first, then weighted score).
Env: Windows PowerShell. The other developer is on another machine; only the git remote is shared.

## STANDARD RULES

RULES:
1. Inspect the repo first (read docs/AGENT_CONTEXT.md, API_CONTRACT.md, SCHEMA.md, relevant code).
2. Follow the agreed architecture and naming.
3. Edit ONLY my directory named in the task.
4. Minimal, targeted changes; no needless rewrites.
5. Clean, typed, small functions.
6. Handle errors with the contract's error shape.
7. Comment only non-obvious logic.
8. Run relevant tests and commands yourself; check imports, syntax and types.
9. Report files changed, what changed, and anything incomplete or assumed.
10. Never claim a test passed unless you ran it; paste the real result.
11. If the task conflicts with the architecture or contract, STOP and report.
GIT: never run add/commit/push/merge/reset/rebase. Show git status and git diff --stat, and propose commands for me to approve.
No secrets or .env commits. Verify package names and commands; don't invent them.
