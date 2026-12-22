"""Weather risk classification, implementing the assessment's risk and load rules.

Boundary semantics
------------------
The brief's table lists ranges whose edges touch (e.g. rain "0.10–0.25" and
"0.25–0.50"). We resolve every edge the same way: a value exactly on a
boundary belongs to the *higher* level, except where the brief itself says
otherwise ("No Travel" for rain and snow is strictly ">", so 1.00 in/hr rain and
3.0 in/hr snow are Severe). Wind values are given as whole mph ("25–34"), so
fractional speeds are treated as half-open intervals: 34.9 mph is Moderate.

    Wind  (mph):    Low <25 | Moderate [25,35) | High [35,45) | Severe [45,55)    | No Travel >=55
    Rain  (in/hr):  Low <0.10 | Moderate [0.10,0.25) | High [0.25,0.50) | Severe [0.50,1.00] | No Travel >1.00
    Snow  (in/hr):  Low <0.5  | Moderate [0.5,1.0)   | High [1.0,2.0)   | Severe [2.0,3.0]   | No Travel >3.0

A checkpoint's level is the worst of its three conditions. Load rules can only
raise that level, never lower it:

    wind >= 55                       -> No Travel (any load; already true by the table)
    45 <= wind < 55 and load > 30,000 lb -> No Travel
    35 <= wind < 45 and load > 40,000 lb -> Severe
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import IntEnum


class RiskLevel(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4

    @property
    def label(self) -> str:
        return _LABELS[self]

    @property
    def key(self) -> str:
        return self.name.lower()


_LABELS = {
    RiskLevel.LOW: "Low",
    RiskLevel.MODERATE: "Moderate",
    RiskLevel.HIGH: "High",
    RiskLevel.SEVERE: "Severe",
    RiskLevel.NO_TRAVEL: "No Travel",
}

# Lower bounds (inclusive) for Moderate, High, Severe, and No Travel.
WIND_MPH_BOUNDS = (25.0, 35.0, 45.0, 55.0)
RAIN_IN_HR_BOUNDS = (0.10, 0.25, 0.50)
RAIN_NO_TRAVEL_ABOVE = 1.00
SNOW_IN_HR_BOUNDS = (0.5, 1.0, 2.0)
SNOW_NO_TRAVEL_ABOVE = 3.0

LOAD_NO_TRAVEL_LB = 30_000  # with Severe-band wind (45–54 mph)
LOAD_SEVERE_LB = 40_000  # with High-band wind (35–44 mph)


@dataclass(frozen=True)
class WeatherSample:
    """Conditions at one place and time, already in the units the rules use."""

    wind_mph: float
    gust_mph: float
    rain_in_hr: float
    snow_in_hr: float


@dataclass(frozen=True)
class RiskAssessment:
    level: RiskLevel
    wind_level: RiskLevel
    rain_level: RiskLevel
    snow_level: RiskLevel
    reasons: tuple[str, ...] = field(default_factory=tuple)


def classify_wind(mph: float) -> RiskLevel:
    moderate, high, severe, no_travel = WIND_MPH_BOUNDS
    if mph >= no_travel:
        return RiskLevel.NO_TRAVEL
    if mph >= severe:
        return RiskLevel.SEVERE
    if mph >= high:
        return RiskLevel.HIGH
    if mph >= moderate:
        return RiskLevel.MODERATE
    return RiskLevel.LOW


def _classify_precip(
    rate: float, bounds: tuple[float, float, float], no_travel_above: float
) -> RiskLevel:
    moderate, high, severe = bounds
    if rate > no_travel_above:
        return RiskLevel.NO_TRAVEL
    if rate >= severe:
        return RiskLevel.SEVERE
    if rate >= high:
        return RiskLevel.HIGH
    if rate >= moderate:
        return RiskLevel.MODERATE
    return RiskLevel.LOW


def classify_rain(in_hr: float) -> RiskLevel:
    return _classify_precip(in_hr, RAIN_IN_HR_BOUNDS, RAIN_NO_TRAVEL_ABOVE)


def classify_snow(in_hr: float) -> RiskLevel:
    return _classify_precip(in_hr, SNOW_IN_HR_BOUNDS, SNOW_NO_TRAVEL_ABOVE)


def apply_load_rules(
    wind_mph: float, load_lb: float, level: RiskLevel
) -> tuple[RiskLevel, str | None]:
    """Escalate `level` for heavy loads in strong wind. Returns (level, reason)."""
    _, high, severe, no_travel = WIND_MPH_BOUNDS
    if severe <= wind_mph < no_travel and load_lb > LOAD_NO_TRAVEL_LB:
        if level < RiskLevel.NO_TRAVEL:
            return (
                RiskLevel.NO_TRAVEL,
                f"Wind {wind_mph:.0f} mph with load over {LOAD_NO_TRAVEL_LB:,} lb → No Travel",
            )
    elif high <= wind_mph < severe and load_lb > LOAD_SEVERE_LB and level < RiskLevel.SEVERE:
        return (
            RiskLevel.SEVERE,
            f"Wind {wind_mph:.0f} mph with load over {LOAD_SEVERE_LB:,} lb → Severe",
        )
    return level, None


def _band_score(value: float, edges: tuple[float, ...]) -> float:
    """Piecewise-linear 0–4 score: 0 at zero, 1.0 at the first edge, etc."""
    lower = 0.0
    for i, upper in enumerate(edges):
        if value < upper:
            return i + (value - lower) / (upper - lower)
        lower = upper
    return 4.0


def continuous_score(sample: WeatherSample, load_lb: float) -> float:
    """Smooth 0–4 severity for the heatmap.

    Its integer part matches the categorical level except right at boundaries,
    and it is never below the level `assess` would return, so the heatmap can't
    look calmer than the checkpoint markers.
    """
    wind = _band_score(sample.wind_mph, WIND_MPH_BOUNDS)
    rain = _band_score(sample.rain_in_hr, (*RAIN_IN_HR_BOUNDS, RAIN_NO_TRAVEL_ABOVE))
    snow = _band_score(sample.snow_in_hr, (*SNOW_IN_HR_BOUNDS, SNOW_NO_TRAVEL_ABOVE))
    level = assess(sample, load_lb).level
    return min(4.0, max(wind, rain, snow, float(level)))


def assess(sample: WeatherSample, load_lb: float) -> RiskAssessment:
    """Classify one checkpoint. Uses sustained wind, as the brief specifies."""
    wind = classify_wind(sample.wind_mph)
    rain = classify_rain(sample.rain_in_hr)
    snow = classify_snow(sample.snow_in_hr)
    level = max(wind, rain, snow)

    reasons: list[str] = []
    if level > RiskLevel.LOW:
        if wind == level:
            reasons.append(f"Wind {sample.wind_mph:.0f} mph → {wind.label}")
        if rain == level:
            reasons.append(f"Rain {sample.rain_in_hr:.2f} in/hr → {rain.label}")
        if snow == level:
            reasons.append(f"Snow {sample.snow_in_hr:.2f} in/hr → {snow.label}")

    escalated, load_reason = apply_load_rules(sample.wind_mph, load_lb, level)
    if load_reason:
        reasons.insert(0, load_reason)
        level = escalated

    return RiskAssessment(
        level=level, wind_level=wind, rain_level=rain, snow_level=snow, reasons=tuple(reasons)
    )
