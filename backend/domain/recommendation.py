"""Summarise each route's risk and pick the recommended route.

Ranking follows the brief's order, with one addition in front:

    0. Fewest No Travel miles   (added: a route through No Travel conditions
                                 should never beat one without them)
    1. Fewest Severe miles
    2. Fewest High miles
    3. Lowest average risk      (distance-weighted, Low=0 … No Travel=4)
    4. Shortest travel time

The comparison is strictly lexicographic, as the brief lists it. Miles are
rounded to 0.1 mi and average risk to 0.01 first, so floating-point noise
can't decide a ranking that is really a tie.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field

from .risk import RiskAssessment, RiskLevel
from .sampling import Checkpoint

MILES_PRECISION = 1
AVG_RISK_PRECISION = 2


@dataclass(frozen=True)
class RouteRiskSummary:
    route_id: str
    length_mi: float
    duration_s: float
    miles_by_level: dict[RiskLevel, float]
    avg_risk: float
    max_level: RiskLevel
    unknown_mi: float = 0.0

    @property
    def no_travel_mi(self) -> float:
        return self.miles_by_level.get(RiskLevel.NO_TRAVEL, 0.0)

    @property
    def severe_mi(self) -> float:
        return self.miles_by_level.get(RiskLevel.SEVERE, 0.0)

    @property
    def high_mi(self) -> float:
        return self.miles_by_level.get(RiskLevel.HIGH, 0.0)

    def rank_key(self) -> tuple[float, float, float, float, float]:
        return (
            round(self.no_travel_mi, MILES_PRECISION),
            round(self.severe_mi, MILES_PRECISION),
            round(self.high_mi, MILES_PRECISION),
            round(self.avg_risk, AVG_RISK_PRECISION),
            self.duration_s,
        )


@dataclass(frozen=True)
class Recommendation:
    route_id: str
    ranking: tuple[str, ...]
    summary: str
    comparisons: dict[str, str] = field(default_factory=dict)
    all_routes_blocked: bool = False


def summarize_route(
    route_id: str,
    length_mi: float,
    duration_s: float,
    checkpoints: Sequence[Checkpoint],
    assessments: Sequence[RiskAssessment | None],
) -> RouteRiskSummary:
    """Distance-weighted risk totals. `None` assessments (no forecast) count as unknown."""
    if len(checkpoints) != len(assessments):
        raise ValueError("each checkpoint needs exactly one assessment slot")
    miles = {level: 0.0 for level in RiskLevel}
    unknown = 0.0
    weighted = 0.0
    max_level = RiskLevel.LOW
    for cp, a in zip(checkpoints, assessments, strict=True):
        if a is None:
            unknown += cp.segment_mi
            continue
        miles[a.level] += cp.segment_mi
        weighted += int(a.level) * cp.segment_mi
        max_level = max(max_level, a.level)
    known = sum(miles.values())
    return RouteRiskSummary(
        route_id=route_id,
        length_mi=length_mi,
        duration_s=duration_s,
        miles_by_level=miles,
        avg_risk=weighted / known if known > 0 else 0.0,
        max_level=max_level,
        unknown_mi=unknown,
    )


def _minutes(seconds: float) -> str:
    total = round(abs(seconds) / 60)
    hours, minutes = divmod(total, 60)
    return f"{hours} h {minutes} min" if hours else f"{minutes} min"


def _deciding_reason(best: RouteRiskSummary, other: RouteRiskSummary) -> str:
    """Why `best` ranks above `other`: the first criterion that differs."""
    b, o = best.rank_key(), other.rank_key()
    time_note = ""
    slower_by = best.duration_s - other.duration_s
    if round(slower_by / 60) > 0:
        time_note = f", at the cost of {_minutes(slower_by)} more driving"

    if b[0] != o[0]:
        return f"avoids {o[0] - b[0]:.1f} mi of No Travel conditions{time_note}"
    if b[1] != o[1]:
        return f"{o[1] - b[1]:.1f} fewer Severe-risk miles{time_note}"
    if b[2] != o[2]:
        return f"{o[2] - b[2]:.1f} fewer High-risk miles{time_note}"
    if b[3] != o[3]:
        return f"lower average risk ({b[3]:.2f} vs {o[3]:.2f}){time_note}"
    if round(-slower_by / 60) > 0:
        return f"same weather risk and {_minutes(slower_by)} faster"
    return "same weather risk and travel time"


def recommend(summaries: Sequence[RouteRiskSummary]) -> Recommendation:
    if not summaries:
        raise ValueError("no routes to rank")
    ranked = sorted(summaries, key=lambda s: s.rank_key())
    best = ranked[0]
    comparisons = {other.route_id: _deciding_reason(best, other) for other in ranked[1:]}
    blocked = best.no_travel_mi > 0

    if blocked:
        text = (
            "Every route crosses No Travel conditions for this load. "
            "Showing the least risky option; consider a different departure time."
        )
    elif best.severe_mi == 0 and best.high_mi == 0 and best.max_level <= RiskLevel.MODERATE:
        text = "No High or Severe weather expected along this route."
    else:
        text = (
            f"Least weather exposure: {best.severe_mi:.1f} Severe and "
            f"{best.high_mi:.1f} High-risk miles."
        )
    return Recommendation(
        route_id=best.route_id,
        ranking=tuple(s.route_id for s in ranked),
        summary=text,
        comparisons=comparisons,
        all_routes_blocked=blocked,
    )
