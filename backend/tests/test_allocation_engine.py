from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app.services.allocation_engine import (
    BookingRequest,
    BusyInterval,
    MachineInfo,
    OperatorInfo,
    check_machine_hard_constraints,
    estimate_duration,
    find_allocation,
    order_bookings_for_batch,
    score_candidate,
)


def _travel(village_a: int, village_b: int) -> int:
    if village_a == village_b:
        return 0
    distances = {
        (1, 2): 45,
        (2, 1): 45,
        (1, 3): 15,
        (3, 1): 15,
        (2, 3): 30,
        (3, 2): 30,
    }
    return distances.get((village_a, village_b), 60)


def _base_booking(
    booking_id: int = 1,
    farmer_id: int = 10,
    village_id: int = 1,
    requested_start: datetime = datetime(2026, 7, 2, 3, 30, tzinfo=timezone.utc),  # 09:00 IST
    priority: int = 2,
    duration_minutes: int = 120,
) -> BookingRequest:
    return BookingRequest(
        booking_id=booking_id,
        farmer_id=farmer_id,
        village_id=village_id,
        machine_type_code="seed_drill",
        billing_unit="acre",
        estimated_quantity=Decimal("4.00"),
        requested_start=requested_start,
        priority=priority,
        estimated_duration_minutes=duration_minutes,
    )


def test_estimate_duration_uses_throughput_and_override() -> None:
    b_default = BookingRequest(
        booking_id=1,
        farmer_id=1,
        village_id=1,
        machine_type_code="seed_drill",
        billing_unit="acre",
        estimated_quantity=Decimal("4.00"),
        requested_start=datetime(2026, 7, 2, 3, 30, tzinfo=timezone.utc),
    )
    assert estimate_duration(b_default) == 180
    assert estimate_duration(b_default, {"seed_drill": 30}) == 120

    b_override = _base_booking(duration_minutes=90)
    assert estimate_duration(b_override) == 90


def test_one_available_machine_returns_suggestion() -> None:
    now = datetime(2026, 7, 2, 2, 0, tzinfo=timezone.utc)
    booking = _base_booking()
    machines = [
        MachineInfo(1, "Seed Drill SD-1", "seed_drill", "available", home_village_id=1)
    ]
    operators = [
        OperatorInfo(1, "Mohan", home_village_id=1, skills=("seed_drill",), is_available=True)
    ]

    result = find_allocation(booking, machines, operators, {}, {}, _travel, now)
    assert result.allocation_status == "suggested"
    assert result.suggestion is not None
    assert result.suggestion.machine_id == 1
    assert result.suggestion.operator_id == 1
    assert result.suggestion.slot_start == booking.requested_start
    assert result.alternatives == []
    assert result.rejected == []


def test_two_machines_nearer_one_wins() -> None:
    now = datetime(2026, 7, 2, 2, 0, tzinfo=timezone.utc)
    booking = _base_booking(village_id=1)
    machines = [
        MachineInfo(1, "Far SD", "seed_drill", "available", home_village_id=2),   # 45 min
        MachineInfo(2, "Near SD", "seed_drill", "available", home_village_id=3),  # 15 min
    ]
    operators = [
        OperatorInfo(1, "Mohan", home_village_id=1, skills=("seed_drill",), is_available=True)
    ]

    result = find_allocation(booking, machines, operators, {}, {}, _travel, now)
    assert result.allocation_status == "suggested"
    assert result.suggestion is not None
    assert result.suggestion.machine_id == 2
    assert len(result.alternatives) == 1
    assert result.alternatives[0].machine_id == 1
    assert result.suggestion.score > result.alternatives[0].score


def test_multiple_competing_bookings_never_get_same_slot() -> None:
    now = datetime(2026, 7, 2, 2, 0, tzinfo=timezone.utc)
    b1 = _base_booking(booking_id=1, farmer_id=101, priority=2)
    b2 = _base_booking(booking_id=2, farmer_id=102, priority=1)  # higher priority
    ordered = order_bookings_for_batch([b1, b2], served_counts={101: 0, 102: 2})
    assert [b.booking_id for b in ordered] == [2, 1]

    machines = [
        MachineInfo(1, "SD-1", "seed_drill", "available", home_village_id=1),
    ]
    operators = [
        OperatorInfo(1, "Mohan", home_village_id=1, skills=("seed_drill",), is_available=True),
    ]
    busy_m: dict[int, list[BusyInterval]] = {}
    busy_o: dict[int, list[BusyInterval]] = {}

    assigned_slots: list[tuple[datetime, datetime]] = []
    for req in ordered:
        res = find_allocation(req, machines, operators, busy_m, busy_o, _travel, now)
        assert res.allocation_status == "suggested"
        assert res.suggestion is not None
        assigned_slots.append((res.suggestion.slot_start, res.suggestion.slot_end))
        interval = BusyInterval(res.suggestion.slot_start, res.suggestion.slot_end, req.village_id)
        busy_m.setdefault(res.suggestion.machine_id, []).append(interval)
        if res.suggestion.operator_id is not None:
            busy_o.setdefault(res.suggestion.operator_id, []).append(interval)

    slot_a, slot_b = assigned_slots
    assert slot_a[1] <= slot_b[0] or slot_b[1] <= slot_a[0]


def test_no_available_machine_returns_no_resource() -> None:
    now = datetime(2026, 7, 2, 2, 0, tzinfo=timezone.utc)
    booking = _base_booking()
    machines = [
        MachineInfo(1, "SD-1", "seed_drill", "broken", home_village_id=1),
    ]
    operators = [
        OperatorInfo(1, "Mohan", home_village_id=1, skills=("seed_drill",), is_available=True)
    ]

    result = find_allocation(booking, machines, operators, {}, {}, _travel, now)
    assert result.allocation_status == "no_resource"
    assert result.suggestion is None
    assert len(result.rejected) == 1
    assert "Under broken" in result.rejected[0].reason


def test_operator_unavailable_rejects_with_reason() -> None:
    now = datetime(2026, 7, 2, 2, 0, tzinfo=timezone.utc)
    booking = _base_booking()
    machines = [
        MachineInfo(1, "SD-1", "seed_drill", "available", home_village_id=1),
    ]
    operators = [
        OperatorInfo(1, "Mohan", home_village_id=1, skills=("seed_drill",), is_available=False),
    ]

    result = find_allocation(booking, machines, operators, {}, {}, _travel, now)
    assert result.allocation_status == "no_resource"
    assert result.suggestion is None
    assert len(result.rejected) == 1
    assert "Operator unavailable" in result.rejected[0].reason


def test_machine_under_maintenance_rejected_and_score_never_resurrects() -> None:
    now = datetime(2026, 7, 2, 2, 0, tzinfo=timezone.utc)
    booking = _base_booking(village_id=1)
    # Machine 1 is in the exact target village (would score 100) but is under maintenance.
    # Machine 2 is further away (village 2) and available.
    machines = [
        MachineInfo(1, "Maint SD", "seed_drill", "maintenance", home_village_id=1),
        MachineInfo(2, "Avail SD", "seed_drill", "available", home_village_id=2),
    ]
    operators = [
        OperatorInfo(1, "Mohan", home_village_id=2, skills=("seed_drill",), is_available=True)
    ]

    # Even though scoring hypothetically gives Machine 1 a higher score, it must stay rejected.
    hypothetic_m1 = score_candidate(booking, machines[0], operators[0], booking.requested_start, 0)
    real_m2 = score_candidate(booking, machines[1], operators[0], booking.requested_start, 45)
    assert hypothetic_m1.total > real_m2.total

    result = find_allocation(booking, machines, operators, {}, {}, _travel, now)
    assert result.allocation_status == "suggested"
    assert result.suggestion is not None
    assert result.suggestion.machine_id == 2
    assert any(r.machine_id == 1 and "Under maintenance" in r.reason for r in result.rejected)


def test_conflicting_overlapping_slot_rejected_and_shifted() -> None:
    now = datetime(2026, 7, 2, 2, 0, tzinfo=timezone.utc)
    req_start = datetime(2026, 7, 2, 3, 30, tzinfo=timezone.utc)  # 09:00 IST
    booking = _base_booking(requested_start=req_start, duration_minutes=120)
    machine = MachineInfo(1, "SD-1", "seed_drill", "available", home_village_id=1)
    operator = OperatorInfo(1, "Mohan", home_village_id=1, skills=("seed_drill",), is_available=True)

    busy = [BusyInterval(req_start, req_start + timedelta(hours=2), village_id=1)]
    reasons = check_machine_hard_constraints(
        booking, machine, req_start, req_start + timedelta(hours=2), 0, busy, _travel
    )
    assert "Conflicting overlapping slot" in reasons

    result = find_allocation(booking, [machine], [operator], {1: busy}, {}, _travel, now)
    assert result.allocation_status == "suggested"
    assert result.suggestion is not None
    assert result.suggestion.slot_start >= req_start + timedelta(hours=2)


def test_travel_buffer_makes_adjacent_slot_infeasible() -> None:
    now = datetime(2026, 7, 2, 2, 0, tzinfo=timezone.utc)
    # Previous job ends at 05:00Z in village 1. Travel 1 -> 2 is 45 min.
    # Booking at 05:30Z in village 2 only has a 30-min gap -> infeasible!
    prev_start = datetime(2026, 7, 2, 3, 0, tzinfo=timezone.utc)
    prev_end = datetime(2026, 7, 2, 5, 0, tzinfo=timezone.utc)
    req_start = datetime(2026, 7, 2, 5, 30, tzinfo=timezone.utc)

    booking = _base_booking(village_id=2, requested_start=req_start, duration_minutes=120)
    machine = MachineInfo(1, "SD-1", "seed_drill", "available", home_village_id=1)
    operator = OperatorInfo(1, "Mohan", home_village_id=2, skills=("seed_drill",), is_available=True)
    busy = [BusyInterval(prev_start, prev_end, village_id=1)]

    reasons = check_machine_hard_constraints(
        booking, machine, req_start, req_start + timedelta(hours=2), 45, busy, _travel
    )
    assert any("Insufficient travel buffer" in r for r in reasons)

    result = find_allocation(booking, [machine], [operator], {1: busy}, {}, _travel, now)
    assert result.allocation_status == "suggested"
    assert result.suggestion is not None
    # Next 60-min step is 06:30Z (90 min after prev_end >= 45 min travel buffer)
    assert result.suggestion.slot_start == datetime(2026, 7, 2, 6, 30, tzinfo=timezone.utc)


def test_deterministic_repeat_results_and_tie_break() -> None:
    now = datetime(2026, 7, 2, 2, 0, tzinfo=timezone.utc)
    booking = _base_booking(village_id=1)
    machines = [
        MachineInfo(10, "SD-10", "seed_drill", "available", home_village_id=1),
        MachineInfo(2, "SD-2", "seed_drill", "available", home_village_id=1),
    ]
    operators = [
        OperatorInfo(9, "Op-9", home_village_id=1, skills=("seed_drill",), is_available=True),
        OperatorInfo(3, "Op-3", home_village_id=1, skills=("seed_drill",), is_available=True),
    ]

    r1 = find_allocation(booking, machines, operators, {}, {}, _travel, now)
    r2 = find_allocation(booking, machines, operators, {}, {}, _travel, now)
    assert r1 == r2
    assert r1.suggestion is not None
    assert r1.suggestion.machine_id == 2
    assert r1.suggestion.operator_id == 3
