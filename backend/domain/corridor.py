"""Grid of weather sample points covering the corridor around the routes.

Points sit on a global lattice (multiples of `spacing_deg` in both lat and lon),
so overlapping trips request the same coordinates and share cached forecasts.
The spacing is chosen per trip so the grid stays under `max_points`, which keeps
both the weather API usage and the heatmap payload bounded for very long trips.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass

from .geo import (
    LatLon,
    cumulative_distances_mi,
    distance_to_polyline_mi,
    point_at_distance,
    simplify,
)

MILES_PER_DEG_LAT = 69.0
SPACING_LADDER_DEG = (0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.75, 1.0, 1.5, 2.0)


@dataclass(frozen=True)
class CorridorGrid:
    spacing_deg: float
    points: tuple[LatLon, ...]


def _estimate_spacing(
    routes: Sequence[Sequence[LatLon]], buffer_mi: float, max_points: int
) -> float:
    total_len = sum(cumulative_distances_mi(r)[-1] for r in routes if len(r) > 1)
    area = total_len * 2 * buffer_mi + math.pi * buffer_mi**2
    mid_lat = sum(p[0] for r in routes for p in r) / max(1, sum(len(r) for r in routes))
    cos_lat = max(0.2, math.cos(math.radians(mid_lat)))
    # Cells are spacing × (spacing·cos lat) in miles² when lon/lat spacing are equal in degrees.
    cell_deg = math.sqrt(area / max_points / cos_lat) / MILES_PER_DEG_LAT
    for step in SPACING_LADDER_DEG:
        if step >= cell_deg:
            return step
    return SPACING_LADDER_DEG[-1]


def _snap(value: float, step: float) -> int:
    return round(value / step)


def build_corridor_grid(
    routes: Sequence[Sequence[LatLon]],
    buffer_mi: float = 20.0,
    max_points: int = 350,
) -> CorridorGrid:
    """Lattice points within `buffer_mi` of any route."""
    routes = [r for r in routes if len(r) >= 2]
    if not routes:
        raise ValueError("no route geometry")
    simplified = [simplify(r, tolerance_mi=1.0) for r in routes]

    ladder = list(SPACING_LADDER_DEG)
    start = ladder.index(_estimate_spacing(simplified, buffer_mi, max_points))
    for spacing in ladder[start:]:
        points = _grid_for_spacing(simplified, buffer_mi, spacing)
        if len(points) <= max_points:
            return CorridorGrid(spacing_deg=spacing, points=points)
    return CorridorGrid(spacing_deg=ladder[-1], points=points[:max_points])


def _grid_for_spacing(
    routes: Sequence[Sequence[LatLon]], buffer_mi: float, spacing: float
) -> tuple[LatLon, ...]:
    candidates: set[tuple[int, int]] = set()
    lat_reach = buffer_mi / MILES_PER_DEG_LAT
    step_mi = max(1.0, spacing * MILES_PER_DEG_LAT / 2)
    for route in routes:
        cum = cumulative_distances_mi(route)
        d = 0.0
        while True:
            lat, lon = point_at_distance(route, cum, d)
            lon_reach = lat_reach / max(0.2, math.cos(math.radians(lat)))
            for i in range(_snap(lat - lat_reach, spacing), _snap(lat + lat_reach, spacing) + 1):
                for j in range(
                    _snap(lon - lon_reach, spacing), _snap(lon + lon_reach, spacing) + 1
                ):
                    candidates.add((i, j))
            if d >= cum[-1]:
                break
            d = min(cum[-1], d + step_mi)

    kept = []
    for i, j in sorted(candidates):
        p = (round(i * spacing, 4), round(j * spacing, 4))
        if any(distance_to_polyline_mi(p, r) <= buffer_mi for r in routes):
            kept.append(p)
    return tuple(kept)
