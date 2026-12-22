"""Place weather checkpoints along a route and estimate when the truck reaches each.

Checkpoints are placed every `interval_mi` from the origin, plus one at the
destination. Each checkpoint "owns" the stretch of road halfway to its
neighbours, so summing owned miles by risk level gives a real distance that
barely depends on the chosen interval (unlike counting checkpoints).

ETAs come from the routing provider's own elapsed-time profile along the
route (time at each instruction or segment), so slow city stretches and fast
interstate stretches are reflected, rather than assuming a constant speed.
"""

from __future__ import annotations

from bisect import bisect_right
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from .geo import LatLon, cumulative_distances_mi, point_at_distance

ALLOWED_INTERVALS_MI = (10, 25, 50)


@dataclass(frozen=True)
class TimeProfile:
    """Monotonic (distance along route, elapsed seconds) pairs."""

    distances_mi: tuple[float, ...]
    elapsed_s: tuple[float, ...]

    def __post_init__(self) -> None:
        if len(self.distances_mi) != len(self.elapsed_s) or len(self.distances_mi) < 2:
            raise ValueError("time profile needs at least two matching points")

    @classmethod
    def linear(cls, length_mi: float, duration_s: float) -> TimeProfile:
        """Constant-speed fallback when the provider gives no breakdown."""
        return cls((0.0, length_mi), (0.0, duration_s))

    def elapsed_at(self, distance_mi: float) -> float:
        d, t = self.distances_mi, self.elapsed_s
        if distance_mi <= d[0]:
            return t[0]
        if distance_mi >= d[-1]:
            return t[-1]
        i = bisect_right(d, distance_mi) - 1
        span = d[i + 1] - d[i]
        frac = 0.0 if span == 0 else (distance_mi - d[i]) / span
        return t[i] + (t[i + 1] - t[i]) * frac


@dataclass(frozen=True)
class Checkpoint:
    index: int
    distance_mi: float
    position: LatLon
    elapsed_s: float
    eta: datetime
    segment_start_mi: float
    segment_end_mi: float

    @property
    def segment_mi(self) -> float:
        return self.segment_end_mi - self.segment_start_mi


def checkpoint_distances(length_mi: float, interval_mi: float) -> list[float]:
    if interval_mi <= 0:
        raise ValueError("interval must be positive")
    marks: list[float] = []
    d = 0.0
    while d < length_mi:
        marks.append(d)
        d += interval_mi
    marks.append(length_mi)
    return marks


def sample_checkpoints(
    points: Sequence[LatLon],
    length_mi: float,
    profile: TimeProfile,
    departure: datetime,
    interval_mi: float,
) -> list[Checkpoint]:
    """Checkpoints every `interval_mi` miles along `points`.

    `length_mi` is the provider's reported route length. The polyline's own
    haversine length is scaled to match it, so positions, distances and the
    time profile all share one distance scale.
    """
    if len(points) < 2:
        raise ValueError("route geometry needs at least two points")
    raw = cumulative_distances_mi(points)
    scale = length_mi / raw[-1] if raw[-1] > 0 else 1.0
    cumulative = [d * scale for d in raw]

    marks = checkpoint_distances(length_mi, interval_mi)
    checkpoints: list[Checkpoint] = []
    for i, d in enumerate(marks):
        start = 0.0 if i == 0 else (marks[i - 1] + d) / 2
        end = length_mi if i == len(marks) - 1 else (d + marks[i + 1]) / 2
        elapsed = profile.elapsed_at(d)
        checkpoints.append(
            Checkpoint(
                index=i,
                distance_mi=d,
                position=point_at_distance(points, cumulative, d),
                elapsed_s=elapsed,
                eta=departure + timedelta(seconds=elapsed),
                segment_start_mi=start,
                segment_end_mi=end,
            )
        )
    return checkpoints
