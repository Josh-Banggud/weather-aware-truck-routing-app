"""Weather heatmap for a circle around the trip, for every hour from departure to +48 h.

The response holds every hour for every grid point, so the frontend can move
the forecast slider without another request. Scores are the continuous 0–4
severity × 10, as integers, to keep the payload compact (−1 = no forecast).
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from domain.corridor import build_corridor_grid
from domain.forecast import floor_hour
from domain.geo import LatLon
from domain.risk import continuous_score
from integrations.weather.open_meteo import OpenMeteoWeather

from .planner import HEATMAP_HOURS, forecast_window

MIN_MARGIN_MI = 50.0
MARGIN_RATIO = 0.2
MAX_GRID_POINTS = 150  # each point is one Open-Meteo call; the free tier is ~10k/day per IP
NO_DATA = -1


@dataclass(frozen=True)
class Heatmap:
    start: datetime
    hours: int
    spacing_deg: float
    points: tuple[LatLon, ...]
    center: LatLon
    radius_mi: float
    scores: tuple[tuple[int, ...], ...]  # scores[point][hour]


def build_heatmap(
    routes: Sequence[Sequence[LatLon]],
    departure: datetime,
    load_lb: float,
    weather: OpenMeteoWeather,
) -> Heatmap:
    grid = build_corridor_grid(
        routes, min_margin_mi=MIN_MARGIN_MI, margin_ratio=MARGIN_RATIO, max_points=MAX_GRID_POINTS
    )
    start = floor_hour(departure)
    first, last = forecast_window(start, HEATMAP_HOURS)
    forecasts = weather.hourly(grid.points, first, last)
    hours = HEATMAP_HOURS + 1  # 0 h … 48 h inclusive

    scores: list[tuple[int, ...]] = []
    for p in grid.points:
        fc = forecasts.get(p)
        row = []
        for h in range(hours):
            sample = fc.at(start + timedelta(hours=h)) if fc else None
            row.append(NO_DATA if sample is None else round(continuous_score(sample, load_lb) * 10))
        scores.append(tuple(row))
    return Heatmap(
        start=start,
        hours=hours,
        spacing_deg=grid.spacing_deg,
        points=grid.points,
        center=grid.center,
        radius_mi=grid.radius_mi,
        scores=tuple(scores),
    )
