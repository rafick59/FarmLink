from datetime import date

from app.services.reproduction_indicators import Event, compute

TODAY = date(2026, 9, 26)


def test_no_events_gives_empty_indicators() -> None:
    result = compute([], "COW", TODAY)
    assert result.calvings == 0 and result.days_open is None and not result.pregnant
    assert result.inseminations_per_conception is None


def test_two_cycles_with_checks_and_calvings() -> None:
    events = [
        Event("CALVING", date(2024, 1, 10)),
        Event("HEAT", date(2024, 3, 1)),
        Event("INSEMINATION", date(2024, 3, 2)),
        Event("PREGNANCY_CHECK", date(2024, 4, 5), "NEGATIVE"),
        Event("INSEMINATION", date(2024, 3, 23)),
        Event("INSEMINATION", date(2024, 4, 12)),
        Event("PREGNANCY_CHECK", date(2024, 5, 20), "POSITIVE"),
        Event("DRY_OFF", date(2024, 11, 20)),
        Event("CALVING", date(2025, 1, 20)),
        Event("INSEMINATION", date(2025, 4, 1)),
    ]

    result = compute(events, "COW", TODAY)

    assert result.calvings == 2 and result.last_calving == date(2025, 1, 20)
    assert result.calving_interval_days == 376 == result.last_calving_interval_days
    # First cycle: conceived on 12/04/2024 after 3 inseminations, 93 days open.
    assert result.average_days_open == 93
    assert result.inseminations_per_conception == 3
    # Current cycle: one insemination, no check yet → still open.
    assert not result.pregnant and result.current_cycle_inseminations == 1
    assert result.days_open == (TODAY - date(2025, 1, 20)).days
    assert result.last_heat == date(2024, 3, 1)


def test_positive_check_makes_her_pregnant_with_an_expected_calving() -> None:
    events = [
        Event("CALVING", date(2026, 1, 1)),
        Event("INSEMINATION", date(2026, 3, 1)),
        Event("INSEMINATION", date(2026, 3, 22)),
        Event("PREGNANCY_CHECK", date(2026, 5, 1), "POSITIVE"),
    ]

    result = compute(events, "COW", TODAY)

    assert result.pregnant and result.conception_date == date(2026, 3, 22)
    assert result.days_open == 80
    assert result.expected_calving == date(2026, 12, 30)
    assert result.inseminations_per_conception == 2


def test_abortion_or_later_negative_check_cancels_the_pregnancy() -> None:
    base = [
        Event("CALVING", date(2026, 1, 1)),
        Event("INSEMINATION", date(2026, 3, 1)),
        Event("PREGNANCY_CHECK", date(2026, 4, 5), "POSITIVE"),
    ]
    aborted = compute([*base, Event("ABORTION", date(2026, 6, 1))], "COW", TODAY)
    assert not aborted.pregnant and aborted.expected_calving is None
    rechecked = compute(
        [*base, Event("PREGNANCY_CHECK", date(2026, 6, 1), "NEGATIVE")], "COW", TODAY
    )
    assert not rechecked.pregnant


def test_gestation_length_follows_the_species() -> None:
    events = [
        Event("INSEMINATION", date(2026, 8, 1)),
        Event("PREGNANCY_CHECK", date(2026, 9, 10), "POSITIVE"),
    ]
    assert compute(events, "SHEEP", TODAY).expected_calving == date(2026, 12, 29)
    # No calving yet: days open are not defined, conception still counts.
    heifer = compute(events, "COW", TODAY)
    assert heifer.days_open is None and heifer.inseminations_per_conception == 1
