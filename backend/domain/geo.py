"""Geometry helpers for route polylines.

Coordinates are (lat, lon) tuples in decimal degrees. Distances are in miles.
The maths here is deliberately simple (spherical Earth, local flat projection
for point-to-segment distance): at the scale of 10–50 mile checkpoints and a
corridor buffer of ~20 miles the error is far below anything that matters.
"""

from __future__ import annotations

import itertools
import math
from bisect import bisect_right
from collections.abc import Sequence

LatLon = tuple[float, float]

EARTH_RADIUS_MI = 3958.7613
METERS_PER_MILE = 1609.344


def haversine_mi(a: LatLon, b: LatLon) -> float:
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * EARTH_RADIUS_MI * math.asin(min(1.0, math.sqrt(h)))


def cumulative_distances_mi(points: Sequence[LatLon]) -> list[float]:
    """Distance from the first point to each point along the polyline."""
    if not points:
        return []
    out = [0.0]
    for prev, cur in itertools.pairwise(points):
        out.append(out[-1] + haversine_mi(prev, cur))
    return out


def point_at_distance(
    points: Sequence[LatLon], cumulative: Sequence[float], target_mi: float
) -> LatLon:
    """Linearly interpolate the position `target_mi` along the polyline."""
    if not points:
        raise ValueError("polyline is empty")
    if target_mi <= 0:
        return points[0]
    if target_mi >= cumulative[-1]:
        return points[-1]
    i = bisect_right(cumulative, target_mi) - 1
    seg_len = cumulative[i + 1] - cumulative[i]
    t = 0.0 if seg_len == 0 else (target_mi - cumulative[i]) / seg_len
    (lat1, lon1), (lat2, lon2) = points[i], points[i + 1]
    return (lat1 + (lat2 - lat1) * t, lon1 + (lon2 - lon1) * t)


def _project(p: LatLon, ref_lat_rad: float) -> tuple[float, float]:
    """Equirectangular projection to miles, accurate over short distances."""
    x = math.radians(p[1]) * math.cos(ref_lat_rad) * EARTH_RADIUS_MI
    y = math.radians(p[0]) * EARTH_RADIUS_MI
    return x, y


def distance_to_polyline_mi(p: LatLon, polyline: Sequence[LatLon]) -> float:
    """Shortest distance from `p` to any segment of `polyline`."""
    if not polyline:
        return math.inf
    ref = math.radians(p[0])
    px, py = _project(p, ref)
    best = math.inf
    prev = _project(polyline[0], ref)
    if len(polyline) == 1:
        return math.hypot(px - prev[0], py - prev[1])
    for q in polyline[1:]:
        cur = _project(q, ref)
        dx, dy = cur[0] - prev[0], cur[1] - prev[1]
        seg2 = dx * dx + dy * dy
        t = (
            0.0
            if seg2 == 0
            else max(0.0, min(1.0, ((px - prev[0]) * dx + (py - prev[1]) * dy) / seg2))
        )
        best = min(best, math.hypot(px - (prev[0] + t * dx), py - (prev[1] + t * dy)))
        prev = cur
    return best


def simplify(points: Sequence[LatLon], tolerance_mi: float) -> list[LatLon]:
    """Douglas–Peucker simplification (iterative, so long routes can't overflow the stack)."""
    n = len(points)
    if n <= 2:
        return list(points)
    keep = [False] * n
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        start, end = stack.pop()
        if end - start < 2:
            continue
        segment = [points[start], points[end]]
        best_i, best_d = -1, -1.0
        for i in range(start + 1, end):
            d = distance_to_polyline_mi(points[i], segment)
            if d > best_d:
                best_i, best_d = i, d
        if best_d > tolerance_mi:
            keep[best_i] = True
            stack.append((start, best_i))
            stack.append((best_i, end))
    return [p for p, k in zip(points, keep, strict=True) if k]


def bounding_box(points: Sequence[LatLon]) -> tuple[float, float, float, float]:
    """(min_lat, min_lon, max_lat, max_lon)."""
    lats = [p[0] for p in points]
    lons = [p[1] for p in points]
    return min(lats), min(lons), max(lats), max(lons)


def offset_point(origin: LatLon, bearing_deg: float, distance_mi: float) -> LatLon:
    """Point reached by travelling `distance_mi` from `origin` on `bearing_deg`."""
    lat1, lon1 = math.radians(origin[0]), math.radians(origin[1])
    brg = math.radians(bearing_deg)
    d = distance_mi / EARTH_RADIUS_MI
    lat2 = math.asin(math.sin(lat1) * math.cos(d) + math.cos(lat1) * math.sin(d) * math.cos(brg))
    lon2 = lon1 + math.atan2(
        math.sin(brg) * math.sin(d) * math.cos(lat1), math.cos(d) - math.sin(lat1) * math.sin(lat2)
    )
    return (math.degrees(lat2), (math.degrees(lon2) + 540) % 360 - 180)


def initial_bearing_deg(a: LatLon, b: LatLon) -> float:
    lat1, lat2 = math.radians(a[0]), math.radians(b[0])
    dlon = math.radians(b[1] - a[1])
    x = math.sin(dlon) * math.cos(lat2)
    y = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dlon)
    return (math.degrees(math.atan2(x, y)) + 360) % 360
