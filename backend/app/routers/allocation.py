from datetime import datetime

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import require_role
from app.models.user import User
from app.schemas.allocation import (
    AllocationAlternativeOut,
    AllocationConfirmRequest,
    AllocationConfirmResponse,
    AllocationExplainResponse,
    AllocationRejectionOut,
    AllocationReleaseResponse,
    AllocationSuggestionOut,
    AllocationSuggestRequest,
    AllocationSuggestResponse,
    BatchSuggestRequest,
    BatchSuggestResponse,
    ScheduleEntryOut,
    ScheduleResponse,
)
from app.services.allocation_engine import AllocationResult
from app.services.allocation_service import (
    confirm_allocation,
    explain_allocation,
    list_schedule_entries,
    release_allocation,
    suggest_batch,
    suggest_for_booking,
)

router = APIRouter(tags=["allocation"])


def _to_suggest_response(res: AllocationResult) -> AllocationSuggestResponse:
    suggestion = (
        AllocationSuggestionOut(
            machine_id=res.suggestion.machine_id,
            machine_name=res.suggestion.machine_name,
            operator_id=res.suggestion.operator_id,
            operator_name=res.suggestion.operator_name,
            slot_start=res.suggestion.slot_start,
            slot_end=res.suggestion.slot_end,
            travel_buffer_minutes=res.suggestion.travel_buffer_minutes,
            score=res.suggestion.score,
            reason=res.suggestion.reason,
        )
        if res.suggestion is not None
        else None
    )
    alternatives = [
        AllocationAlternativeOut(
            machine_id=alt.machine_id,
            machine_name=alt.machine_name,
            operator_id=alt.operator_id,
            operator_name=alt.operator_name,
            slot_start=alt.slot_start,
            slot_end=alt.slot_end,
            travel_buffer_minutes=alt.travel_buffer_minutes,
            score=alt.score,
            reason=alt.reason,
        )
        for alt in res.alternatives
    ]
    rejected = [
        AllocationRejectionOut(
            machine_id=rej.machine_id,
            machine_name=rej.machine_name,
            reason=rej.reason,
        )
        for rej in res.rejected
    ]
    return AllocationSuggestResponse(
        booking_id=res.booking_id,
        allocation_status=res.allocation_status,
        suggestion=suggestion,
        alternatives=alternatives,
        rejected=rejected,
    )


@router.post("/allocation/suggest", response_model=AllocationSuggestResponse)
def suggest_allocation_endpoint(
    payload: AllocationSuggestRequest,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> AllocationSuggestResponse:
    res = suggest_for_booking(db, payload.booking_id)
    return _to_suggest_response(res)


@router.post(
    "/allocation/confirm",
    response_model=AllocationConfirmResponse,
    status_code=status.HTTP_201_CREATED,
)
def confirm_allocation_endpoint(
    payload: AllocationConfirmRequest,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> AllocationConfirmResponse:
    allocation, job = confirm_allocation(
        db,
        booking_id=payload.booking_id,
        machine_id=payload.machine_id,
        operator_id=payload.operator_id,
        slot_start=payload.slot_start,
        slot_end=payload.slot_end,
        actor=admin,
    )
    return AllocationConfirmResponse(
        id=allocation.id,
        booking_id=allocation.booking_id,
        machine_id=allocation.machine_id,
        operator_id=allocation.operator_id,
        slot_start=allocation.slot.lower,
        slot_end=allocation.slot.upper,
        travel_buffer_minutes=allocation.travel_buffer_minutes,
        score=allocation.score,
        reason=allocation.reason,
        status=allocation.status,
        job_id=job.id,
    )


@router.post("/allocation/suggest-batch", response_model=BatchSuggestResponse)
def suggest_batch_endpoint(
    payload: BatchSuggestRequest,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> BatchSuggestResponse:
    results = suggest_batch(db, payload.date)
    items = [_to_suggest_response(r) for r in results]
    return BatchSuggestResponse(date=payload.date, items=items, total=len(items))


@router.post("/allocation/{allocation_id}/release", response_model=AllocationReleaseResponse)
def release_allocation_endpoint(
    allocation_id: int,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> AllocationReleaseResponse:
    allocation = release_allocation(db, allocation_id, admin)
    return AllocationReleaseResponse(
        id=allocation.id,
        booking_id=allocation.booking_id,
        status=allocation.status,
        booking_status=allocation.booking.status,
    )


@router.get("/schedule", response_model=ScheduleResponse)
def get_schedule_endpoint(
    from_dt: datetime = Query(..., alias="from"),
    to_dt: datetime = Query(..., alias="to"),
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> ScheduleResponse:
    rows = list_schedule_entries(db, from_dt, to_dt)
    items = [
        ScheduleEntryOut(
            allocation_id=alloc.id,
            booking_id=alloc.booking_id,
            machine_id=alloc.machine_id,
            machine_name=alloc.machine.name,
            operator_id=alloc.operator_id,
            operator_name=alloc.operator.user.name if alloc.operator is not None else None,
            farmer_name=alloc.booking.farmer.user.name,
            village_name=alloc.booking.field.village.name,
            slot_start=alloc.slot.lower,
            slot_end=alloc.slot.upper,
            travel_buffer_minutes=alloc.travel_buffer_minutes,
            status=alloc.status,
            booking_status=alloc.booking.status,
        )
        for alloc in rows
    ]
    return ScheduleResponse(items=items, total=len(items))


@router.get("/allocation/explain/{booking_id}", response_model=AllocationExplainResponse)
def explain_allocation_endpoint(
    booking_id: int,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> AllocationExplainResponse:
    booking, allocation, result = explain_allocation(db, booking_id)
    return AllocationExplainResponse(
        booking_id=booking.id,
        booking_status=booking.status,
        allocation_id=allocation.id if allocation is not None else None,
        stored_reason=allocation.reason if allocation is not None else None,
        rejected=[
            AllocationRejectionOut(
                machine_id=rej.machine_id,
                machine_name=rej.machine_name,
                reason=rej.reason,
            )
            for rej in result.rejected
        ],
    )
