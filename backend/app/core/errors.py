from typing import Any

from fastapi import Request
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
