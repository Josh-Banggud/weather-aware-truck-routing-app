from datetime import UTC, datetime

import pytest

from domain.recommendation import RouteRiskSummary, recommend, summarize_route
from domain.risk import RiskAssessment, RiskLevel
from domain.sampling import Checkpoint

L, M, H, S, N = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)
T0 = datetime(2026, 12, 23, tzinfo=UTC)


def summary(
    rid: str,
    *,
    no_travel: float = 0,
    severe: float = 0,
    high: float = 0,
    avg: float = 0,
    hours: float = 10,
) -> RouteRiskSummary:
    miles = {lvl: 0.0 for lvl in RiskLevel}
    miles.update({N: no_travel, S: severe, H: high})
    top = max((lvl for lvl, mi in miles.items() if mi > 0), default=L)
    return RouteRiskSummary(rid, 500, hours * 3600, miles, avg, top)


def test_fewest_severe_miles_wins_over_speed() -> None:
    rec = recommend([summary("fast", severe=5, hours=8), summary("safe", severe=0, hours=12)])
    assert rec.route_id == "safe"
    assert "5.0 fewer Severe-risk miles" in rec.comparisons["fast"]
    assert "4 h 0 min more driving" in rec.comparisons["fast"]


def test_high_miles_break_severe_tie() -> None:
    rec = recommend([summary("a", severe=2, high=30), summary("b", severe=2, high=10)])
    assert rec.ranking == ("b", "a")


def test_average_risk_breaks_high_tie() -> None:
    rec = recommend([summary("a", high=10, avg=1.4), summary("b", high=10, avg=0.9)])
    assert rec.route_id == "b"


def test_travel_time_is_last_tiebreaker() -> None:
    rec = recommend([summary("slow", avg=0.5, hours=11), summary("quick", avg=0.5, hours=9)])
    assert rec.route_id == "quick"
    assert rec.comparisons["slow"] == "same weather risk and 2 h 0 min faster"


def test_no_travel_ranks_below_any_severe_route() -> None:
    rec = recommend([summary("blocked", no_travel=1, hours=5), summary("rough", severe=200)])
    assert rec.route_id == "rough"
    assert not rec.all_routes_blocked


def test_all_routes_blocked_is_flagged() -> None:
    rec = recommend([summary("a", no_travel=10), summary("b", no_travel=3)])
    assert rec.route_id == "b"
    assert rec.all_routes_blocked


def test_float_noise_does_not_decide_ranking() -> None:
    rec = recommend([summary("a", severe=10.00001, hours=9), summary("b", severe=10.0, hours=10)])
    assert rec.route_id == "a"


def _cp(i: int, start: float, end: float) -> Checkpoint:
    return Checkpoint(i, start, (0.0, 0.0), 0.0, T0, start, end)


def _a(level: RiskLevel) -> RiskAssessment:
    return RiskAssessment(level, level, L, L)


def test_summary_is_distance_weighted() -> None:
    cps = [_cp(0, 0, 5), _cp(1, 5, 30), _cp(2, 30, 40)]
    s = summarize_route("r", 40, 3600, cps, [_a(L), _a(S), _a(H)])
    assert s.severe_mi == 25
    assert s.high_mi == 10
    assert s.avg_risk == pytest.approx((0 * 5 + 3 * 25 + 2 * 10) / 40)
    assert s.max_level == S


def test_missing_forecast_counts_as_unknown() -> None:
    cps = [_cp(0, 0, 10), _cp(1, 10, 20)]
    s = summarize_route("r", 20, 3600, cps, [_a(M), None])
    assert s.unknown_mi == 10
    assert s.avg_risk == 1.0
