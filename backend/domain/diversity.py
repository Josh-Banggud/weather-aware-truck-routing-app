"""Make sure route options are genuinely different.

Routing APIs may return fewer alternatives than asked for, or alternatives that
differ only by a few blocks. These helpers measure how much two routes share,
reject detours that double back on themselves, and propose via-points to force
a different corridor when needed.
"""

from __future__ import annotations

from collections.abc import Sequence

from .geo import (
    LatLon,
    cumulative_distances_mi,
    distance_to_polyline_mi,
    haversine_mi,
    initial_bearing_deg,
    offset_point,
    point_at_distance,
    simplify,
)

SHARED_WITHIN_MI = 0.5
DUPLICATE_OVERLAP = 0.85  # routes sharing more than this fraction are "the same"


def _resample(points: Sequence[LatLon], step_mi: float) -> list[LatLon]:
    cum = cumulative_distances_mi(points)
    total = cum[-1]
    n = max(2, int(total / step_mi) + 1)
    return [point_at_distance(points, cum, total * i / (n - 1)) for i in range(n)]


def overlap_ratio(a: Sequence[LatLon], b: Sequence[LatLon], step_mi: float = 2.0) -> float:
    """Fraction of route `a` (by distance) lying within 0.5 mi of route `b`."""
    samples = _resample(a, step_mi)
    b_simple = simplify(b, tolerance_mi=0.1)
    shared = sum(1 for p in samples if distance_to_polyline_mi(p, b_simple) <= SHARED_WITHIN_MI)
    return shared / len(samples)


def is_duplicate(a: Sequence[LatLon], b: Sequence[LatLon]) -> bool:
    return min(overlap_ratio(a, b), overlap_ratio(b, a)) >= DUPLICATE_OVERLAP


def has_backtrack(points: Sequence[LatLon], step_mi: float = 3.0, gap_mi: float = 10.0) -> bool:
    """True if the route passes the same spot twice (a spur out to a via-point and back)."""
    samples = _resample(points, step_mi)
    min_index_gap = max(2, int(gap_mi / step_mi))
    for i, p in enumerate(samples):
        for q in samples[i + min_index_gap :]:
            if haversine_mi(p, q) < 1.0:
                return True
    return False


def detour_candidates(points: Sequence[LatLon], length_mi: float) -> list[LatLon]:
    """Via-points to the left and right of the route, at its midpoint and thirds.

    The sideways offset grows with trip length (15–100 mi) so a long-haul trip
    is pushed onto a different highway rather than a parallel street.
    """
    cum = cumulative_distances_mi(points)
    total = cum[-1]
    offset = max(15.0, min(100.0, 0.15 * length_mi))
    candidates: list[LatLon] = []
    for frac in (0.5, 0.33, 0.67):
        here = point_at_distance(points, cum, total * frac)
        ahead = point_at_distance(points, cum, min(total, total * frac + max(1.0, total * 0.05)))
        bearing = initial_bearing_deg(here, ahead)
        for side in (90, -90):
            candidates.append(offset_point(here, bearing + side, offset))
    return candidates
