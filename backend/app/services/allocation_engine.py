from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, time, timedelta, timezone
from decimal import Decimal

IST = timezone(timedelta(hours=5, minutes=30))
WORKDAY_START = time(6, 0)
WORKDAY_END = time(19, 0)
SEARCH_DAYS = 3
STEP_MINUTES = 60

DEFAULT_THROUGHPUT_MINUTES_PER_UNIT: dict[str, int] = {
    "tractor_rotavator": 60,
    "seed_drill": 45,
    "combine_harvester": 30,
    "straw_reaper": 35,
    "small_tool": 480,
}

DEFAULT_UNIT_MINUTES: dict[str, int] = {
    "hour": 60,
    "acre": 45,
    "day": 480,
}

TravelTimeFn = Callable[[int, int], int]


@dataclass(frozen=True)
class BusyInterval:
    start: datetime
    end: datetime
    village_id: int


@dataclass(frozen=True)
class MachineInfo:
    id: int
    name: str
    machine_type_code: str
    status: str
    home_village_id: int
    needs_operator: bool = True


@dataclass(frozen=True)
class OperatorInfo:
    id: int
    name: str
    home_village_id: int
    skills: tuple[str, ...]
    is_available: bool = True


@dataclass(frozen=True)
class BookingRequest:
    booking_id: int
    farmer_id: int
    village_id: int
    machine_type_code: str
    billing_unit: str
    estimated_quantity: Decimal
    requested_start: datetime
    priority: int = 2
    estimated_duration_minutes: int | None = None
    farmer_served_count: int = 0


@dataclass(frozen=True)
class ScoreBreakdown:
    proximity: float
    fairness: float
    operator_affinity: float
    slot_fit: float
    total: float


@dataclass(frozen=True)
class Candidate:
    machine_id: int
    machine_name: str
    operator_id: int | None
    operator_name: str | None
    slot_start: datetime
    slot_end: datetime
    travel_buffer_minutes: int
    score: float
    score_breakdown: ScoreBreakdown
    reason: str


@dataclass(frozen=True)
class Rejection:
    machine_id: int
    machine_name: str
    operator_id: int | None = None
    reasons: list[str] = field(default_factory=list)
    reason: str = ""


@dataclass(frozen=True)
class AllocationResult:
    booking_id: int
    allocation_status: str
    suggestion: Candidate | None
    alternatives: list[Candidate]
    rejected: list[Rejection]


def estimate_duration(
    booking: BookingRequest,
    throughput_config: dict[str, int] | None = None,
) -> int:
    if booking.estimated_duration_minutes is not None and booking.estimated_duration_minutes > 0:
        return booking.estimated_duration_minutes

    config = throughput_config if throughput_config is not None else DEFAULT_THROUGHPUT_MINUTES_PER_UNIT
    minutes_per_unit = config.get(
        booking.machine_type_code,
        DEFAULT_UNIT_MINUTES.get(booking.billing_unit, 60),
    )
    return max(30, math.ceil(float(booking.estimated_quantity) * minutes_per_unit))


def _resolve_origin_village(
    home_village_id: int,
    slot_start: datetime,
    busy_intervals: list[BusyInterval],
) -> int:
    prior = [b for b in busy_intervals if b.end <= slot_start]
    if not prior:
        return home_village_id
    latest = max(prior, key=lambda b: b.end)
    return latest.village_id


def _check_schedule_and_travel(
    slot_start: datetime,
    slot_end: datetime,
    target_village_id: int,
    travel_buffer_minutes: int,
    busy_intervals: list[BusyInterval],
    travel_fn: TravelTimeFn,
) -> list[str]:
    reasons: list[str] = []
    buffered_start = slot_start - timedelta(minutes=travel_buffer_minutes)

    for interval in busy_intervals:
        if buffered_start < interval.end and slot_end > interval.start:
            if slot_start < interval.end and slot_end > interval.start:
                reasons.append("Conflicting overlapping slot")
            else:
                reasons.append(
                    f"Insufficient travel buffer ({travel_buffer_minutes} min required)"
                )
            break

    for interval in busy_intervals:
        if interval.start >= slot_end:
            return_travel = travel_fn(target_village_id, interval.village_id)
            if slot_end + timedelta(minutes=return_travel) > interval.start:
                reasons.append(
                    f"Insufficient travel time ({return_travel} min) before next job"
                )
                break

    return reasons


def check_machine_hard_constraints(
    booking: BookingRequest,
    machine: MachineInfo,
    slot_start: datetime,
    slot_end: datetime,
    travel_buffer_minutes: int,
    busy_intervals: list[BusyInterval],
    travel_fn: TravelTimeFn,
) -> list[str]:
    reasons: list[str] = []
    if machine.machine_type_code != booking.machine_type_code:
        reasons.append(
            f"Machine type '{machine.machine_type_code}' != '{booking.machine_type_code}'"
        )
    if machine.status != "available":
        reasons.append(f"Under {machine.status}")
    reasons.extend(
        _check_schedule_and_travel(
            slot_start,
            slot_end,
            booking.village_id,
            travel_buffer_minutes,
            busy_intervals,
            travel_fn,
        )
    )
    return reasons


def check_operator_hard_constraints(
    booking: BookingRequest,
    operator: OperatorInfo,
    slot_start: datetime,
    slot_end: datetime,
    travel_buffer_minutes: int,
    busy_intervals: list[BusyInterval],
    travel_fn: TravelTimeFn,
) -> list[str]:
    reasons: list[str] = []
    if not operator.is_available:
        reasons.append("Operator unavailable")
    if booking.machine_type_code not in operator.skills:
        reasons.append(f"Operator lacks skill '{booking.machine_type_code}'")
    reasons.extend(
        _check_schedule_and_travel(
            slot_start,
            slot_end,
            booking.village_id,
            travel_buffer_minutes,
            busy_intervals,
            travel_fn,
        )
    )
    return reasons


def score_candidate(
    booking: BookingRequest,
    machine: MachineInfo,
    operator: OperatorInfo | None,
    slot_start: datetime,
    travel_buffer_minutes: int,
) -> ScoreBreakdown:
    # Weights: proximity 40, fairness 30, operator affinity 15, slot fit 15.
    proximity = max(0.0, 40.0 * (1.0 - min(travel_buffer_minutes, 120) / 120.0))

    priority_points = {1: 20.0, 2: 12.0, 3: 4.0}.get(booking.priority, 12.0)
    fairness_bonus = max(0.0, 10.0 - min(booking.farmer_served_count, 5) * 2.0)
    fairness = priority_points + fairness_bonus

    if operator is None:
        operator_affinity = 15.0
    else:
        if operator.home_village_id == booking.village_id:
            loc_pts = 10.0
        elif operator.home_village_id == machine.home_village_id:
            loc_pts = 7.0
        else:
            loc_pts = 4.0
        skill_pts = 5.0 if booking.machine_type_code in operator.skills else 0.0
        operator_affinity = loc_pts + skill_pts

    delay_hours = max(0.0, (slot_start - booking.requested_start).total_seconds() / 3600.0)
    slot_fit = max(0.0, 15.0 * (1.0 - min(delay_hours, 72.0) / 72.0))

    total = round(proximity + fairness + operator_affinity + slot_fit, 2)
    return ScoreBreakdown(
        proximity=round(proximity, 2),
        fairness=round(fairness, 2),
        operator_affinity=round(operator_affinity, 2),
        slot_fit=round(slot_fit, 2),
        total=total,
    )


def _generate_candidate_slots(
    requested_start: datetime,
    now: datetime,
    duration_minutes: int,
) -> list[tuple[datetime, datetime]]:
    start_anchor = max(requested_start, now)
    horizon_end = start_anchor + timedelta(days=SEARCH_DAYS)
    slots: list[tuple[datetime, datetime]] = []

    cursor = start_anchor
    while cursor < horizon_end:
        cursor_ist = cursor.astimezone(IST)
        day_start_ist = datetime.combine(cursor_ist.date(), WORKDAY_START, tzinfo=IST)
        day_end_ist = datetime.combine(cursor_ist.date(), WORKDAY_END, tzinfo=IST)

        if cursor_ist < day_start_ist:
            cursor = day_start_ist.astimezone(timezone.utc)
            continue

        slot_end = cursor + timedelta(minutes=duration_minutes)
        slot_end_ist = slot_end.astimezone(IST)
        if slot_end_ist > day_end_ist:
            next_day_ist = datetime.combine(
                cursor_ist.date() + timedelta(days=1), WORKDAY_START, tzinfo=IST
            )
            cursor = next_day_ist.astimezone(timezone.utc)
            continue

        slots.append((cursor, slot_end))
        cursor = cursor + timedelta(minutes=STEP_MINUTES)

    return slots


def _build_reason(
    booking: BookingRequest,
    machine: MachineInfo,
    operator: OperatorInfo | None,
    slot_start: datetime,
    travel_buffer_minutes: int,
) -> str:
    parts = [
        "Free in slot"
        if slot_start == booking.requested_start
        else f"Shifted to {slot_start.isoformat().replace('+00:00', 'Z')}",
        f"{travel_buffer_minutes} min travel buffer from {machine.home_village_id}"
        if travel_buffer_minutes > 0
        else "Already in target village",
    ]
    if operator is not None:
        parts.append(f"operator {operator.name} qualified")
    if booking.priority == 1:
        parts.append("highest priority tier")
    return "; ".join(parts)


def find_allocation(
    booking: BookingRequest,
    machines: list[MachineInfo],
    operators: list[OperatorInfo],
    busy_machine: dict[int, list[BusyInterval]],
    busy_operator: dict[int, list[BusyInterval]],
    travel_fn: TravelTimeFn,
    now: datetime,
    throughput_config: dict[str, int] | None = None,
) -> AllocationResult:
    duration_minutes = estimate_duration(booking, throughput_config)
    slots = _generate_candidate_slots(booking.requested_start, now, duration_minutes)

    candidates: list[Candidate] = []
    rejected: list[Rejection] = []

    for machine in machines:
        if machine.machine_type_code != booking.machine_type_code or machine.status != "available":
            reasons = check_machine_hard_constraints(
                booking,
                machine,
                booking.requested_start,
                booking.requested_start + timedelta(minutes=duration_minutes),
                0,
                busy_machine.get(machine.id, []),
                travel_fn,
            )
            rejected.append(
                Rejection(
                    machine_id=machine.id,
                    machine_name=machine.name,
                    reasons=reasons,
                    reason="; ".join(reasons),
                )
            )
            continue

        machine_busy = busy_machine.get(machine.id, [])
        machine_candidates: list[Candidate] = []
        first_slot_rejection_reasons: list[str] = []

        for slot_start, slot_end in slots:
            machine_origin = _resolve_origin_village(
                machine.home_village_id, slot_start, machine_busy
            )
            machine_travel = travel_fn(machine_origin, booking.village_id)
            m_reasons = check_machine_hard_constraints(
                booking,
                machine,
                slot_start,
                slot_end,
                machine_travel,
                machine_busy,
                travel_fn,
            )
            if m_reasons:
                if not first_slot_rejection_reasons:
                    first_slot_rejection_reasons = m_reasons
                continue

            if not machine.needs_operator:
                breakdown = score_candidate(booking, machine, None, slot_start, machine_travel)
                machine_candidates.append(
                    Candidate(
                        machine_id=machine.id,
                        machine_name=machine.name,
                        operator_id=None,
                        operator_name=None,
                        slot_start=slot_start,
                        slot_end=slot_end,
                        travel_buffer_minutes=machine_travel,
                        score=breakdown.total,
                        score_breakdown=breakdown,
                        reason=_build_reason(
                            booking, machine, None, slot_start, machine_travel
                        ),
                    )
                )
                break

            op_rejection_reasons: list[str] = []
            for operator in operators:
                op_busy = busy_operator.get(operator.id, [])
                op_origin = _resolve_origin_village(
                    operator.home_village_id, slot_start, op_busy
                )
                op_travel = travel_fn(op_origin, booking.village_id)
                o_reasons = check_operator_hard_constraints(
                    booking,
                    operator,
                    slot_start,
                    slot_end,
                    op_travel,
                    op_busy,
                    travel_fn,
                )
                if o_reasons:
                    if not op_rejection_reasons:
                        op_rejection_reasons = o_reasons
                    continue

                effective_buffer = max(machine_travel, op_travel)
                breakdown = score_candidate(
                    booking, machine, operator, slot_start, effective_buffer
                )
                machine_candidates.append(
                    Candidate(
                        machine_id=machine.id,
                        machine_name=machine.name,
                        operator_id=operator.id,
                        operator_name=operator.name,
                        slot_start=slot_start,
                        slot_end=slot_end,
                        travel_buffer_minutes=effective_buffer,
                        score=breakdown.total,
                        score_breakdown=breakdown,
                        reason=_build_reason(
                            booking, machine, operator, slot_start, effective_buffer
                        ),
                    )
                )

            if machine_candidates:
                break
            if op_rejection_reasons and not first_slot_rejection_reasons:
                first_slot_rejection_reasons = op_rejection_reasons

        if machine_candidates:
            candidates.extend(machine_candidates)
        else:
            reasons = first_slot_rejection_reasons or ["No feasible slot or operator in 3-day window"]
            rejected.append(
                Rejection(
                    machine_id=machine.id,
                    machine_name=machine.name,
                    reasons=reasons,
                    reason="; ".join(reasons),
                )
            )

    candidates.sort(
        key=lambda c: (
            -c.score,
            c.slot_start,
            c.machine_id,
            c.operator_id if c.operator_id is not None else 0,
        )
    )

    if not candidates:
        return AllocationResult(
            booking_id=booking.booking_id,
            allocation_status="no_resource",
            suggestion=None,
            alternatives=[],
            rejected=rejected,
        )

    suggestion = candidates[0]
    alternatives: list[Candidate] = []
    seen_pairs: set[tuple[int, int | None]] = {(suggestion.machine_id, suggestion.operator_id)}
    for candidate in candidates[1:]:
        pair = (candidate.machine_id, candidate.operator_id)
        if pair in seen_pairs:
            continue
        seen_pairs.add(pair)
        alternatives.append(candidate)
        if len(alternatives) == 3:
            break

    return AllocationResult(
        booking_id=booking.booking_id,
        allocation_status="suggested",
        suggestion=suggestion,
        alternatives=alternatives,
        rejected=rejected,
    )


def order_bookings_for_batch(
    bookings: list[BookingRequest],
    served_counts: dict[int, int],
) -> list[BookingRequest]:
    return sorted(
        bookings,
        key=lambda b: (
            b.priority,
            served_counts.get(b.farmer_id, b.farmer_served_count),
            b.requested_start,
            b.booking_id,
        ),
    )
