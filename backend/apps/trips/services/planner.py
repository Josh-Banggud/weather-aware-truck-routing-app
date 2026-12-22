"""Trip planning: routes → checkpoints → weather at ETA → risk → recommendation.

This module orchestrates the pure domain functions and the provider adapters.
It knows nothing about HTTP; the API layer validates input and serialises the
`TripPlan` it returns.
"""

from __future__ import annotations

import logging
import math
import uuid
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta

from domain.diversity import detour_candidates, has_backtrack, is_duplicate
from domain.forecast import HourlyForecast
from domain.geo import LatLon, cumulative_distances_mi, simplify
from domain.recommendation import (
    Recommendation,
    RouteRiskSummary,
    recommend,
    summarize_route,
)
from domain.risk import RiskAssessment, WeatherSample, assess
from domain.sampling import Checkpoint, sample_checkpoints
from integrations.http import NoRouteError
from integrations.routing.base import RouteOption, RoutingProvider
from integrations.weather.open_meteo import MAX_FORECAST_DAYS, OpenMeteoWeather

logger = logging.getLogger(__name__)

TARGET_ROUTES = 3
MAX_DETOUR_DURATION_RATIO = 1.5  # ignore forced detours >50% slower than the fastest route
CHECKPOINT_SNAP_DEG = 0.05  # ~3.5 mi; weather models are coarser than this anyway
DISPLAY_TOLERANCE_MI = 0.02
FORECAST_BLOCK_DAYS = 3  # fetch whole 3-day blocks so cache keys repeat across trips
HEATMAP_HOURS = 48
ROUTE_LABELS = "ABC"


@dataclass(frozen=True)
class Location:
    label: str
    lat: float
    lon: float

    @property
    def point(self) -> LatLon:
        return (self.lat, self.lon)


@dataclass(frozen=True)
class TripRequest:
    origin: Location
    destination: Location
    departure: datetime
    load_lb: float
    interval_mi: int


@dataclass(frozen=True)
class CheckpointResult:
    checkpoint: Checkpoint
    weather: WeatherSample | None
    assessment: RiskAssessment | None


@dataclass(frozen=True)
class PlannedRoute:
    id: str
    label: str
    source: str  # "provider" or "detour"
    option: RouteOption
    display_points: tuple[LatLon, ...]
    display_elapsed_s: tuple[float, ...]
    checkpoints: tuple[CheckpointResult, ...]
    summary: RouteRiskSummary


@dataclass(frozen=True)
class TripPlan:
    plan_id: str
    request: TripRequest
    routing_provider: str
    truck_profile: bool
    routes: tuple[PlannedRoute, ...]
    recommendation: Recommendation
    warnings: tuple[str, ...] = field(default_factory=tuple)


class TripPlanningError(Exception):
    """The trip can't be planned for a reason the user can act on."""


# --- Routes -----------------------------------------------------------------


def gather_routes(
    routing: RoutingProvider, req: TripRequest, target: int = TARGET_ROUTES
) -> list[tuple[RouteOption, str]]:
    """Up to `target` distinct routes: provider alternatives first, then forced detours."""
    o, d = req.origin.point, req.destination.point
    try:
        found = routing.routes(o, d, req.departure, req.load_lb, max_alternatives=target - 1)
    except NoRouteError as exc:
        raise TripPlanningError("No drivable route was found between these locations.") from exc

    kept: list[tuple[RouteOption, str]] = []
    for r in found:
        if not any(is_duplicate(r.points, k.points) for k, _ in kept):
            kept.append((r, "provider"))
        if len(kept) == target:
            return kept

    base = kept[0][0]
    candidates = detour_candidates(base.points, base.length_mi)
    # Try two via-points (left and right of the route) at a time, in parallel.
    with ThreadPoolExecutor(max_workers=2) as pool:
        for i in range(0, len(candidates), 2):
            batch = candidates[i : i + 2]
            results = pool.map(
                lambda via: routing.route_via(o, via, d, req.departure, req.load_lb), batch
            )
            for r in results:
                if r is None or r.duration_s > base.duration_s * MAX_DETOUR_DURATION_RATIO:
                    continue
                if has_backtrack(r.points):
                    continue
                if any(is_duplicate(r.points, k.points) for k, _ in kept):
                    continue
                kept.append((r, "detour"))
                if len(kept) == target:
                    return kept
    return kept


# --- Weather ------------------------------------------------------------------


def snap(p: LatLon, step: float = CHECKPOINT_SNAP_DEG) -> LatLon:
    return (round(round(p[0] / step) * step, 4), round(round(p[1] / step) * step, 4))


def forecast_window(start: datetime, hours_needed: float) -> tuple[date, date]:
    """Whole 3-day blocks from the start date, clamped to the forecast horizon."""
    first = start.astimezone(UTC).date()
    last_needed = (start + timedelta(hours=hours_needed + 1)).astimezone(UTC).date()
    days = (last_needed - first).days + 1
    blocks = math.ceil(days / FORECAST_BLOCK_DAYS)
    last = first + timedelta(days=blocks * FORECAST_BLOCK_DAYS - 1)
    horizon = datetime.now(UTC).date() + timedelta(days=MAX_FORECAST_DAYS - 1)
    return first, min(last, horizon)


def _display_geometry(option: RouteOption) -> tuple[tuple[LatLon, ...], tuple[float, ...]]:
    """Simplified line for the map, with elapsed seconds at each vertex (for the truck marker)."""
    pts = simplify(option.points, DISPLAY_TOLERANCE_MI)
    cum = cumulative_distances_mi(pts)
    scale = option.length_mi / cum[-1] if cum[-1] > 0 else 1.0
    elapsed = tuple(round(option.time_profile.elapsed_at(c * scale)) for c in cum)
    return tuple((round(lat, 5), round(lon, 5)) for lat, lon in pts), elapsed


# --- Plan ---------------------------------------------------------------------


def plan_trip(req: TripRequest, routing: RoutingProvider, weather: OpenMeteoWeather) -> TripPlan:
    warnings: list[str] = []
    options = gather_routes(routing, req)
    if len(options) < TARGET_ROUTES:
        warnings.append(f"Only {len(options)} distinct route(s) could be found for this trip.")

    sampled = [
        sample_checkpoints(
            opt.points, opt.length_mi, opt.time_profile, req.departure, req.interval_mi
        )
        for opt, _ in options
    ]
    longest_s = max(opt.duration_s for opt, _ in options)
    start, end = forecast_window(req.departure, max(longest_s / 3600, HEATMAP_HOURS))
    forecasts = weather.hourly((snap(cp.position) for cps in sampled for cp in cps), start, end)

    routes: list[PlannedRoute] = []
    unknown_total = 0.0
    for idx, ((opt, source), cps) in enumerate(zip(options, sampled, strict=True)):
        results = [
            _assess_checkpoint(cp, forecasts.get(snap(cp.position)), req.load_lb) for cp in cps
        ]
        route_id = f"route-{ROUTE_LABELS[idx].lower()}"
        summary = summarize_route(
            route_id, opt.length_mi, opt.duration_s, cps, [r.assessment for r in results]
        )
        unknown_total += summary.unknown_mi
        display_points, display_elapsed = _display_geometry(opt)
        routes.append(
            PlannedRoute(
                id=route_id,
                label=f"Route {ROUTE_LABELS[idx]}",
                source=source,
                option=opt,
                display_points=display_points,
                display_elapsed_s=display_elapsed,
                checkpoints=tuple(results),
                summary=summary,
            )
        )

    if unknown_total > 0:
        warnings.append(
            "Part of the trip is beyond the available forecast; those miles are shown as unknown "
            "and are not counted in the risk totals."
        )
    if not routing.truck_profile:
        warnings.append(
            "Routes come from a car-routing fallback (no TomTom key configured), so truck "
            "restrictions and truck speeds are not applied."
        )

    return TripPlan(
        plan_id=uuid.uuid4().hex,
        request=req,
        routing_provider=routing.name,
        truck_profile=routing.truck_profile,
        routes=tuple(routes),
        recommendation=recommend([r.summary for r in routes]),
        warnings=tuple(warnings),
    )


def _assess_checkpoint(
    cp: Checkpoint, forecast: HourlyForecast | None, load_lb: float
) -> CheckpointResult:
    sample = forecast.at(cp.eta) if forecast else None
    return CheckpointResult(
        checkpoint=cp,
        weather=sample,
        assessment=assess(sample, load_lb) if sample else None,
    )


def route_geometries(plan: TripPlan) -> list[Sequence[LatLon]]:
    return [r.display_points for r in plan.routes]
