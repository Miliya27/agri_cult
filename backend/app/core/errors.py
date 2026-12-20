from typing import Any

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class APIError(Exception):
    def __init__(
        self,
        status_code: int,
        detail: str,
        code: str,
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail
        self.code = code
        self.extra = extra or {}


async def api_error_handler(_request: Request, exc: APIError) -> JSONResponse:
    content: dict[str, Any] = {"detail": exc.detail, "code": exc.code, **exc.extra}
    return JSONResponse(status_code=exc.status_code, content=content)


def _format_loc(loc: tuple[Any, ...]) -> str:
    parts = [str(part) for part in loc if part not in {"body", "query", "path", "header"}]
    return ".".join(parts) if parts else "request"


async def validation_error_handler(
    _request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    formatted_errors: list[dict[str, str]] = []
    for err in exc.errors():
        field = _format_loc(tuple(err.get("loc", ())))
        message = str(err.get("msg", "Invalid value"))
        formatted_errors.append({"field": field, "message": message})

    if formatted_errors:
        first = formatted_errors[0]
        detail = f"{first['field']}: {first['message']}"
    else:
        detail = "Validation error"

    return JSONResponse(
        status_code=422,
        content={
            "detail": detail,
            "code": "VALIDATION_ERROR",
            "errors": formatted_errors,
        },
    )
