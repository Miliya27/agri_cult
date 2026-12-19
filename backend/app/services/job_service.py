from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import APIError
from app.models.job import FuelLog, Job, JobPhoto
from app.models.user import User
from app.services.booking_service import transition_booking

MAX_IMAGE_BYTES = 5 * 1024 * 1024
UPLOADS_DIR = Path(__file__).resolve().parents[2] / "uploads"

IMAGE_EXTENSIONS: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


def _resolve_image_extension(content_type: str | None, filename: str | None) -> str:
    if not content_type or not content_type.lower().startswith("image/"):
        raise APIError(400, "Uploaded file must be an image", "INVALID_FILE_TYPE")
    ct = content_type.lower().split(";")[0].strip()
    if ct in IMAGE_EXTENSIONS:
        return IMAGE_EXTENSIONS[ct]
    if filename and "." in filename:
        ext = "." + filename.rsplit(".", 1)[-1].lower()
        if ext in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
            return ext
    return ".jpg"


def upload_job_photo(
    job_id: int,
    *,
    filename: str | None,
    content_type: str | None,
    data: bytes,
) -> str:
    if len(data) == 0:
        raise APIError(400, "Uploaded image is empty", "EMPTY_FILE")
    if len(data) > MAX_IMAGE_BYTES:
        raise APIError(413, "Image exceeds 5 MB limit", "FILE_TOO_LARGE")

    ext = _resolve_image_extension(content_type, filename)
    object_name = f"jobs/{job_id}/{uuid.uuid4().hex}{ext}"

    settings = get_settings()
    supabase_ready = bool(
        settings.supabase_url.strip()
        and settings.supabase_service_key.strip()
        and settings.supabase_bucket.strip()
        and "YOUR_PROJECT_REF" not in settings.supabase_url
    )

    if supabase_ready:
        base_url = settings.supabase_url.rstrip("/")
        bucket = settings.supabase_bucket.strip()
        upload_url = f"{base_url}/storage/v1/object/{bucket}/{object_name}"
        headers = {
            "Authorization": f"Bearer {settings.supabase_service_key}",
            "apikey": settings.supabase_service_key,
            "Content-Type": content_type or "application/octet-stream",
            "x-upsert": "true",
        }
        try:
            response = httpx.post(upload_url, headers=headers, content=data, timeout=15.0)
            response.raise_for_status()
        except httpx.HTTPError as exc:
            raise APIError(502, "Failed to upload photo to storage", "STORAGE_UPLOAD_FAILED") from exc
        return f"{base_url}/storage/v1/object/public/{bucket}/{object_name}"

    target_path = UPLOADS_DIR / object_name
    target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(data)
    return f"/uploads/{object_name}"


def generate_invoice_for_confirmed_job(db: Session, job: Job, actor: User) -> None:
    from app.services.billing_service import generate_invoice

    generate_invoice(db, job, actor)


def _assert_active_allocation(job: Job) -> None:
    if job.allocation.status != "active":
        raise APIError(
            409,
            "Cannot modify a job whose allocation has been released",
            "ALLOCATION_NOT_ACTIVE",
        )


def start_job(
    db: Session,
    job: Job,
    *,
    start_meter: Decimal,
    actor: User,
) -> Job:
    _assert_active_allocation(job)
    if job.status != "assigned":
        raise APIError(
            409,
            f"Job must be in 'assigned' status to start (got '{job.status}')",
            "INVALID_JOB_STATUS",
        )

    job.status = "in_progress"
    job.started_at = datetime.now(timezone.utc)
    job.start_meter = start_meter
    transition_booking(db, job.booking, "in_progress", actor)
    db.commit()
    db.refresh(job)
    return job


def complete_job(
    db: Session,
    job: Job,
    *,
    end_meter: Decimal,
    area_acres: Decimal | None,
    diesel_litres: Decimal | None,
    photo_filename: str | None,
    photo_content_type: str | None,
    photo_bytes: bytes,
    actor: User,
) -> Job:
    _assert_active_allocation(job)
    if job.status != "in_progress":
        raise APIError(
            409,
            f"Job must be in 'in_progress' status to complete (got '{job.status}')",
            "JOB_NOT_IN_PROGRESS",
        )
    if job.start_meter is None or end_meter < job.start_meter:
        raise APIError(
            422,
            "end_meter must be greater than or equal to start_meter",
            "METER_DECREASING",
        )
    if area_acres is not None and area_acres <= Decimal("0"):
        raise APIError(422, "area_acres must be greater than 0", "INVALID_AREA")
    if diesel_litres is not None and diesel_litres <= Decimal("0"):
        raise APIError(422, "diesel_litres must be greater than 0", "INVALID_FUEL")

    photo_url = upload_job_photo(
        job.id,
        filename=photo_filename,
        content_type=photo_content_type,
        data=photo_bytes,
    )

    hours_worked = (end_meter - job.start_meter).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    job.end_meter = end_meter
    job.area_acres = area_acres
    job.hours_worked = hours_worked
    job.completed_at = datetime.now(timezone.utc)
    job.status = "completed"

    db.add(JobPhoto(job_id=job.id, url=photo_url, kind="completion"))

    if diesel_litres is not None:
        db.add(
            FuelLog(
                machine_id=job.allocation.machine_id,
                job_id=job.id,
                litres=diesel_litres,
            )
        )

    job.allocation.machine.engine_hours = (
        job.allocation.machine.engine_hours + hours_worked
    ).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)

    transition_booking(db, job.booking, "completed", actor)
    db.commit()
    db.refresh(job)
    return job


def confirm_job(db: Session, job: Job, actor: User) -> Job:
    if job.status != "completed":
        raise APIError(
            409,
            f"Job must be in 'completed' status to confirm (got '{job.status}')",
            "JOB_NOT_COMPLETED",
        )
    job.status = "confirmed"
    job.farmer_confirmed_at = datetime.now(timezone.utc)
    generate_invoice_for_confirmed_job(db, job, actor)
    db.commit()
    db.refresh(job)
    return job


def add_fuel_log(
    db: Session,
    job: Job,
    *,
    litres: Decimal,
    cost: Decimal | None,
) -> FuelLog:
    _assert_active_allocation(job)
    fuel_log = FuelLog(
        machine_id=job.allocation.machine_id,
        job_id=job.id,
        litres=litres,
        cost=cost,
    )
    db.add(fuel_log)
    db.commit()
    db.refresh(fuel_log)
    return fuel_log
