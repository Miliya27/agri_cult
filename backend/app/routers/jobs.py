from decimal import Decimal

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.db import get_db
from app.core.errors import APIError
from app.core.security import require_role
from app.models.booking import Allocation, Booking
from app.models.farmer import Farmer
from app.models.fleet import Operator
from app.models.job import Job
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.job import FuelCreateRequest, FuelLogOut, JobResponse, JobStartRequest
from app.services.job_service import add_fuel_log, complete_job, confirm_job, start_job

router = APIRouter(prefix="/jobs", tags=["jobs"])


def _load_job_or_404(db: Session, job_id: int) -> Job:
    job = db.scalar(
        select(Job)
        .options(
            joinedload(Job.booking),
            joinedload(Job.allocation).joinedload(Allocation.machine),
            joinedload(Job.photos),
            joinedload(Job.fuel_logs),
        )
        .where(Job.id == job_id)
    )
    if job is None:
        raise APIError(404, "Job not found", "JOB_NOT_FOUND")
    return job


def _assert_job_read_access(db: Session, job: Job, current_user: User) -> None:
    if current_user.role == "admin":
        return
    if current_user.role == "operator":
        operator = db.scalar(select(Operator).where(Operator.user_id == current_user.id))
        if operator is None or job.allocation.operator_id != operator.id:
            raise APIError(403, "Not authorized to access this job", "FORBIDDEN")
        if job.allocation.status != "active" and job.status == "assigned":
            raise APIError(
                409,
                "This job's allocation has been released and is no longer actionable",
                "ALLOCATION_NOT_ACTIVE",
            )
        return
    if current_user.role == "farmer":
        farmer = db.scalar(select(Farmer).where(Farmer.user_id == current_user.id))
        if farmer is None or job.booking.farmer_id != farmer.id:
            raise APIError(403, "Not authorized to access this job", "FORBIDDEN")
        return
    raise APIError(403, "Not authorized to access this job", "FORBIDDEN")


def _assert_assigned_operator(db: Session, job: Job, current_user: User) -> None:
    operator = db.scalar(select(Operator).where(Operator.user_id == current_user.id))
    if operator is None or job.allocation.operator_id != operator.id:
        raise APIError(403, "Only the assigned operator can perform this action", "FORBIDDEN")


@router.get("", response_model=PaginatedResponse[JobResponse])
def list_jobs(
    job_status: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_role("farmer", "operator", "admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[JobResponse]:
    stmt = (
        select(Job)
        .join(Job.allocation)
        .join(Job.booking)
        .options(selectinload(Job.photos), selectinload(Job.fuel_logs))
    )
    count_stmt = select(func.count()).select_from(Job).join(Job.allocation).join(Job.booking)

    if current_user.role == "operator":
        operator = db.scalar(select(Operator).where(Operator.user_id == current_user.id))
        if operator is None:
            return PaginatedResponse(items=[], total=0)
        # Hide stale unstarted jobs from released allocations while preserving executed job history.
        op_filter = (Allocation.operator_id == operator.id) & or_(
            Allocation.status == "active",
            Job.status != "assigned",
        )
        stmt = stmt.where(op_filter)
        count_stmt = count_stmt.where(op_filter)
    elif current_user.role == "farmer":
        farmer = db.scalar(select(Farmer).where(Farmer.user_id == current_user.id))
        if farmer is None:
            return PaginatedResponse(items=[], total=0)
        stmt = stmt.where(Booking.farmer_id == farmer.id)
        count_stmt = count_stmt.where(Booking.farmer_id == farmer.id)

    if job_status is not None:
        stmt = stmt.where(Job.status == job_status)
        count_stmt = count_stmt.where(Job.status == job_status)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(stmt.order_by(Job.id.desc()).limit(limit).offset(offset)).all()
    return PaginatedResponse(
        items=[JobResponse.model_validate(row) for row in rows],
        total=total,
    )


@router.get("/{job_id}", response_model=JobResponse)
def get_job(
    job_id: int,
    current_user: User = Depends(require_role("farmer", "operator", "admin")),
    db: Session = Depends(get_db),
) -> JobResponse:
    job = _load_job_or_404(db, job_id)
    _assert_job_read_access(db, job, current_user)
    return JobResponse.model_validate(job)


@router.post("/{job_id}/start", response_model=JobResponse)
def start_job_endpoint(
    job_id: int,
    payload: JobStartRequest,
    operator_user: User = Depends(require_role("operator")),
    db: Session = Depends(get_db),
) -> JobResponse:
    job = _load_job_or_404(db, job_id)
    _assert_assigned_operator(db, job, operator_user)
    updated = start_job(db, job, start_meter=payload.start_meter, actor=operator_user)
    return JobResponse.model_validate(_load_job_or_404(db, updated.id))


@router.post("/{job_id}/complete", response_model=JobResponse)
async def complete_job_endpoint(
    job_id: int,
    end_meter: Decimal = Form(...),
    area_acres: Decimal | None = Form(default=None),
    diesel_litres: Decimal | None = Form(default=None),
    photo: UploadFile = File(...),
    operator_user: User = Depends(require_role("operator")),
    db: Session = Depends(get_db),
) -> JobResponse:
    job = _load_job_or_404(db, job_id)
    _assert_assigned_operator(db, job, operator_user)
    if job.allocation.status != "active":
        raise APIError(
            409,
            "Cannot complete a job whose allocation has been released",
            "ALLOCATION_NOT_ACTIVE",
        )
    photo_bytes = await photo.read()
    updated = complete_job(
        db,
        job,
        end_meter=end_meter,
        area_acres=area_acres,
        diesel_litres=diesel_litres,
        photo_filename=photo.filename,
        photo_content_type=photo.content_type,
        photo_bytes=photo_bytes,
        actor=operator_user,
    )
    return JobResponse.model_validate(_load_job_or_404(db, updated.id))


@router.post("/{job_id}/confirm", response_model=JobResponse)
def confirm_job_endpoint(
    job_id: int,
    farmer_user: User = Depends(require_role("farmer")),
    db: Session = Depends(get_db),
) -> JobResponse:
    job = _load_job_or_404(db, job_id)
    farmer = db.scalar(select(Farmer).where(Farmer.user_id == farmer_user.id))
    if farmer is None or job.booking.farmer_id != farmer.id:
        raise APIError(403, "Only the booking farmer can confirm this job", "FORBIDDEN")
    updated = confirm_job(db, job, farmer_user)
    return JobResponse.model_validate(_load_job_or_404(db, updated.id))


@router.post("/{job_id}/fuel", response_model=FuelLogOut, status_code=status.HTTP_201_CREATED)
def add_fuel_endpoint(
    job_id: int,
    payload: FuelCreateRequest,
    operator_user: User = Depends(require_role("operator")),
    db: Session = Depends(get_db),
) -> FuelLogOut:
    job = _load_job_or_404(db, job_id)
    _assert_assigned_operator(db, job, operator_user)
    fuel_log = add_fuel_log(db, job, litres=payload.litres, cost=payload.cost)
    return FuelLogOut.model_validate(fuel_log)
