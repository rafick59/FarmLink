"""Configurable thresholds of the health rules (CLAUDE.md §4).

Resolution order for an animal: its own value > its farm's value > the default.
Percentages compare an animal to its own 7-day average.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ThresholdRule:
    key: str
    default: float
    minimum: float
    maximum: float
    unit: str
    per_animal: bool  # False: a farm-wide setting (collar and radio maintenance)


RULES: dict[str, ThresholdRule] = {
    rule.key: rule
    for rule in (
        # Rumination over 24 h, as a % of the animal's 7-day average.
        ThresholdRule("RUMINATION_WATCH_PCT", 80, 50, 100, "%", True),
        ThresholdRule("RUMINATION_ALERT_PCT", 60, 30, 95, "%", True),
        # Lying time over 24 h: allowed deviation from the animal's usual range.
        ThresholdRule("LYING_DEVIATION_PCT", 20, 5, 60, "%", True),
        # Steps / activity above this % of the average → possible heat.
        ThresholdRule("ACTIVITY_HEAT_PCT", 180, 120, 400, "%", True),
        # A collar silent for this long is « offline » (3 missed 15-min reports).
        ThresholdRule("OFFLINE_MINUTES", 45, 20, 240, "min", False),
        # Maintenance alert below this collar battery voltage.
        ThresholdRule("BATTERY_LOW_MV", 3400, 3000, 3900, "mV", False),
    )
}


def check_consistency(values: dict[str, float]) -> None:
    """Raise ValueError when effective thresholds contradict each other."""
    if values["RUMINATION_ALERT_PCT"] >= values["RUMINATION_WATCH_PCT"]:
        raise ValueError("The rumination alert threshold must be below the watch threshold")
