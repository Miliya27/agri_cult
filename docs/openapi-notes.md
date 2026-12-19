# OpenAPI Notes

The running FastAPI backend serves the live, machine-readable API reference automatically:

- **Interactive Swagger UI:** `http://localhost:8000/docs`
- **Raw OpenAPI JSON schema:** `http://localhost:8000/openapi.json`

## Relationship to `docs/API_CONTRACT.md`

- `docs/API_CONTRACT.md` is the human-readable source of truth agreed between frontend and backend developers.
- `/docs` and `/openapi.json` from the running backend are the **live reference** that always reflects the currently implemented routes, request/response schemas, status codes, and validation rules.
- When generating or updating typed frontend clients, compare `/openapi.json` against `docs/API_CONTRACT.md`. Any intentional contract change must go through a pull request updating `docs/API_CONTRACT.md` followed by notifying the other developer (never changed silently).
