from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.core.config import get_settings
from app.core.errors import APIError, api_error_handler, validation_error_handler
from app.routers import (
    allocation,
    analytics,
    auth,
    billing,
    bookings,
    farmers,
    fields,
    jobs,
    machines,
    maintenance,
    notifications,
    operators,
    payments,
    tools,
    villages,
)
from app.services.job_service import UPLOADS_DIR


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Dharti API", version="0.1.0")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_exception_handler(APIError, api_error_handler)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    app.include_router(auth.router, prefix="/api/v1")
    app.include_router(villages.router, prefix="/api/v1")
    app.include_router(machines.router, prefix="/api/v1")
    app.include_router(operators.router, prefix="/api/v1")
    app.include_router(farmers.router, prefix="/api/v1")
    app.include_router(fields.router, prefix="/api/v1")
    app.include_router(bookings.router, prefix="/api/v1")
    app.include_router(allocation.router, prefix="/api/v1")
    app.include_router(jobs.router, prefix="/api/v1")
    app.include_router(billing.router, prefix="/api/v1")
    app.include_router(payments.router, prefix="/api/v1")
    app.include_router(maintenance.router, prefix="/api/v1")
    app.include_router(tools.router, prefix="/api/v1")
    app.include_router(notifications.router, prefix="/api/v1")
    app.include_router(analytics.router, prefix="/api/v1")

    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

    @app.get("/api/v1/health")
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
