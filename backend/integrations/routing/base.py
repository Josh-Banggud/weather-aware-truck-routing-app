"""Provider-neutral routing types."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from domain.geo import LatLon
from domain.sampling import TimeProfile


@dataclass(frozen=True)
class RouteOption:
    points: tuple[LatLon, ...]
    length_mi: float
    duration_s: float
    time_profile: TimeProfile
    traffic_delay_s: float = 0.0
    via: LatLon | None = None


class RoutingProvider(Protocol):
    name: str
    truck_profile: bool

    def routes(
        self,
        origin: LatLon,
        destination: LatLon,
        departure: datetime,
        load_lb: float,
        max_alternatives: int,
    ) -> list[RouteOption]:
        """Fastest route first, then up to `max_alternatives` alternatives."""
        ...

    def route_via(
        self,
        origin: LatLon,
        via: LatLon,
        destination: LatLon,
        departure: datetime,
        load_lb: float,
    ) -> RouteOption | None:
        """One route forced through `via`; None if the provider can't route it."""
        ...
