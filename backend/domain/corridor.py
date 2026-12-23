"""Grid of weather sample points covering a circle around the routes.

The circle is centred on the routes' bounding box and reaches every route point
plus a margin, so the heatmap reads as a regional weather field with a clear,
round edge rather than a thin band along the lines.

Points sit on a global lattice (multiples of `spacing_deg` in both lat and lon),
so overlapping trips request the same coordinates and share cached forecasts.
The spacing is chosen per trip so the grid stays under `max_points`, which keeps
both the weather API usage and the heatmap payload bounded for very long trips.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass

from .geo import LatLon, haversine_mi

MILES_PER_DEG_LAT = 69.0
SPACING_LADDER_DEG = (0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0)


@dataclass(frozen=True)
class CorridorGrid:
    spacing_deg: float
    points: tuple[LatLon, ...]
    center: LatLon
    radius_mi: float


def trip_circle(
    routes: Sequence[Sequence[LatLon]], min_margin_mi: float, margin_ratio: float
) -> tuple[LatLon, float]:
    """Centre of the routes' bounding box, and a radius reaching all of them plus a margin."""
    lats = [p[0] for r in routes for p in r]
    lons = [p[1] for r in routes for p in r]
    center = ((min(lats) + max(lats)) / 2, (min(lons) + max(lons)) / 2)
    reach = max(haversine_mi(center, p) for r in routes for p in r)
    return center, reach + max(min_margin_mi, reach * margin_ratio)


def _points_in_circle(center: LatLon, radius_mi: float, spacing: float) -> list[LatLon]:
    lat_reach = radius_mi / MILES_PER_DEG_LAT
    lon_reach = lat_reach / max(0.2, math.cos(math.radians(center[0])))
    rows = range(
        math.floor((center[0] - lat_reach) / spacing) - 1,
        math.ceil((center[0] + lat_reach) / spacing) + 2,
    )
    cols = range(
        math.floor((center[1] - lon_reach) / spacing) - 1,
        math.ceil((center[1] + lon_reach) / spacing) + 2,
    )
    # One cell of slack outside the circle, so the field is complete right up to its edge.
    limit = radius_mi + spacing * MILES_PER_DEG_LAT
    points = []
    for i in rows:
        lat = round(i * spacing, 4)
        if abs(lat) > 85:
            continue
        for j in cols:
            p = (lat, round(j * spacing, 4))
            if haversine_mi(center, p) <= limit:
                points.append(p)
    return points


def build_corridor_grid(
    routes: Sequence[Sequence[LatLon]],
    min_margin_mi: float = 50.0,
    margin_ratio: float = 0.2,
    max_points: int = 300,
) -> CorridorGrid:
    """Lattice points covering a circle around the routes.

    The circle reaches the farthest route point plus `margin_ratio` of that
    distance, but at least `min_margin_mi`, so short trips still show the weather
    around them.
    """
    routes = [r for r in routes if len(r) >= 2]
    if not routes:
        raise ValueError("no route geometry")
    center, radius = trip_circle(routes, min_margin_mi, margin_ratio)

    for spacing in SPACING_LADDER_DEG:
        points = _points_in_circle(center, radius, spacing)
        if len(points) <= max_points:
            break
    else:
        # Very long trips: keep widening the spacing rather than dropping points,
        # which would leave part of the circle without data.
        while len(points) > max_points:
            spacing = round(spacing * 1.5, 4)
            points = _points_in_circle(center, radius, spacing)
    return CorridorGrid(
        spacing_deg=spacing,
        points=tuple(points),
        center=(round(center[0], 4), round(center[1], 4)),
        radius_mi=math.ceil(radius * 10) / 10,  # round up: never cut a route point off
    )
