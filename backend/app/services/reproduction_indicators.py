"""Reproduction indicators of a female, computed from her events (no database access).

A reproductive cycle starts at a calving. In each cycle, conception is the last
insemination before the first positive pregnancy check — or, when the next calving
arrives without a recorded check, the cycle's last insemination.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from statistics import mean

# Average gestation length, in days.
GESTATION_DAYS = {"COW": 283, "SHEEP": 150, "GOAT": 150}

CALVING_TYPES = {"CALVING", "BIRTH"}
INSEMINATION_TYPES = {"INSEMINATION", "MATING"}
POSITIVE_CHECK = "POSITIVE"
NEGATIVE_CHECK = "NEGATIVE"


@dataclass(frozen=True)
class Event:
    kind: str
    day: date
    outcome: str | None = None


@dataclass(frozen=True)
class ReproductionIndicators:
    calvings: int
    last_calving: date | None
    calving_interval_days: float | None  # average over consecutive calvings
    last_calving_interval_days: int | None
    days_open: int | None  # current cycle: to conception, or to today while open
    average_days_open: float | None  # cycles that ended in a conception
    inseminations_per_conception: float | None
    current_cycle_inseminations: int
    pregnant: bool
    conception_date: date | None
    expected_calving: date | None
    last_heat: date | None


def _is_positive_check(event: Event) -> bool:
    if event.kind == "PREGNANCY":  # legacy « gestation » event
        return True
    return event.kind == "PREGNANCY_CHECK" and event.outcome == POSITIVE_CHECK


def _is_negative_check(event: Event) -> bool:
    return event.kind == "PREGNANCY_CHECK" and event.outcome == NEGATIVE_CHECK


def _conception(cycle: list[Event], ends_with_calving: bool) -> tuple[date | None, int]:
    """Conception date of a cycle and the number of inseminations it took."""
    inseminations: list[date] = []
    for event in cycle:
        if event.kind in INSEMINATION_TYPES:
            inseminations.append(event.day)
        elif _is_positive_check(event) and inseminations:
            return inseminations[-1], len(inseminations)
        elif event.kind == "ABORTION":  # the pregnancy is lost: counting restarts
            inseminations = []
    if ends_with_calving and inseminations:
        return inseminations[-1], len(inseminations)
    return None, len(inseminations)


def compute(events: list[Event], species: str, today: date) -> ReproductionIndicators:
    ordered = sorted(events, key=lambda event: event.day)
    calvings = sorted({event.day for event in ordered if event.kind in CALVING_TYPES})

    # Cycles: before the first calving, then from each calving to the next.
    bounds = [date.min, *calvings, date.max]
    cycles = [
        [e for e in ordered if bounds[i] <= e.day < bounds[i + 1] and e.kind not in CALVING_TYPES]
        for i in range(len(bounds) - 1)
    ]

    counts: list[int] = []
    days_open_done: list[int] = []
    for index, cycle in enumerate(cycles[:-1]):  # every cycle closed by a calving
        conceived_on, count = _conception(cycle, ends_with_calving=True)
        if conceived_on is not None:
            counts.append(count)
            if index > 0:  # days open are counted from a calving
                days_open_done.append((conceived_on - calvings[index - 1]).days)

    current = cycles[-1]
    conception, current_count = _conception(current, ends_with_calving=False)
    if conception is not None:
        after = [e for e in current if e.day > conception]
        if any(_is_negative_check(e) or e.kind == "ABORTION" for e in after):
            conception = None
    if conception is not None:
        counts.append(current_count)

    last_calving = calvings[-1] if calvings else None
    intervals = [
        (later - earlier).days for earlier, later in zip(calvings, calvings[1:], strict=False)
    ]
    if last_calving is None:
        days_open = None
    elif conception is not None:
        days_open = (conception - last_calving).days
    else:
        days_open = (today - last_calving).days
    if conception is not None and last_calving is not None:
        days_open_done.append((conception - last_calving).days)
    heats = [e.day for e in ordered if e.kind == "HEAT"]

    return ReproductionIndicators(
        calvings=len(calvings),
        last_calving=last_calving,
        calving_interval_days=round(mean(intervals), 1) if intervals else None,
        last_calving_interval_days=intervals[-1] if intervals else None,
        days_open=days_open,
        average_days_open=round(mean(days_open_done), 1) if days_open_done else None,
        inseminations_per_conception=round(mean(counts), 2) if counts else None,
        current_cycle_inseminations=sum(1 for e in current if e.kind in INSEMINATION_TYPES),
        pregnant=conception is not None,
        conception_date=conception,
        expected_calving=(
            conception + timedelta(days=GESTATION_DAYS.get(species, 283))
            if conception is not None
            else None
        ),
        last_heat=heats[-1] if heats else None,
    )
