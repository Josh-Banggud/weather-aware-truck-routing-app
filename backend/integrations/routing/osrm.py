"""OSRM routing (public demo server). Development fallback only.

The public server has a car profile and no truck restrictions, and its usage
policy allows only light use. It lets the app run without any API key; the
response tells the frontend the routes are not truck-aware.
Per-segment `annotations` give elapsed time along the geometry.
"""

from __future__ import annotations

from datetime import datetime
from itertools import accumulate
from typing import Any

import httpx

from domain.geo import METERS_PER_MILE, LatLon
from domain.sampling import TimeProfile

from ..http import NoRouteError, ProviderError, request_json
from .base import RouteOption


class OsrmRouting:
    name = "osrm"
    truck_profile = False

    def __init__(self, client: httpx.Client, base_url: str) -> None:
        self._client = client
        self._base = base_url.rstrip("/")

    def _call(self, locations: list[LatLon], alternatives: int) -> list[RouteOption]:
        coords = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in locations)
        params = {
            "alternatives": str(alternatives) if alternatives else "false",
            "overview": "full",
            "geometries": "geojson",
            "annotations": "distance,duration",
            "steps": "false",
        }
        data = request_json(
            self._client, self.name, "GET", f"{self._base}/route/v1/driving/{coords}", params=params
        )
        if data.get("code") != "Ok" or not data.get("routes"):
            if data.get("code") in {"NoRoute", "NoSegment"}:
                raise NoRouteError(self.name, "no route between these points")
            raise ProviderError(self.name, f"unexpected response code {data.get('code')}")
        return [_parse_route(r) for r in data["routes"]]

    def routes(
        self,
        origin: LatLon,
        destination: LatLon,
        departure: datetime,
        load_lb: float,
        max_alternatives: int,
    ) -> list[RouteOption]:
        return self._call([origin, destination], max_alternatives)

    def route_via(
        self,
        origin: LatLon,
        via: LatLon,
        destination: LatLon,
        departure: datetime,
        load_lb: float,
    ) -> RouteOption | None:
        try:
            route = self._call([origin, via, destination], 0)[0]
        except NoRouteError:
            return None
        return RouteOption(
            points=route.points,
            length_mi=route.length_mi,
            duration_s=route.duration_s,
            time_profile=route.time_profile,
            via=via,
        )


def _parse_route(raw: dict[str, Any]) -> RouteOption:
    points: list[LatLon] = [(lat, lon) for lon, lat in raw["geometry"]["coordinates"]]
    length_mi = raw["distance"] / METERS_PER_MILE
    duration_s = float(raw["duration"])
    seg_d: list[float] = []
    seg_t: list[float] = []
    for leg in raw.get("legs", []):
        ann = leg.get("annotation") or {}
        seg_d.extend(ann.get("distance", []))
        seg_t.extend(ann.get("duration", []))

    if seg_d and len(seg_d) == len(seg_t):
        distances = [0.0, *(d / METERS_PER_MILE for d in accumulate(seg_d))]
        elapsed = [0.0, *accumulate(seg_t)]
        # Collapse zero-length segments so distances stay strictly increasing.
        d_out, t_out = [distances[0]], [elapsed[0]]
        for d, t in zip(distances[1:], elapsed[1:], strict=True):
            if d > d_out[-1]:
                d_out.append(d)
                t_out.append(t)
        profile = (
            TimeProfile(tuple(d_out), tuple(t_out))
            if len(d_out) >= 2
            else TimeProfile.linear(length_mi, duration_s)
        )
    else:
        profile = TimeProfile.linear(length_mi, duration_s)

    if len(points) < 2:
        raise ProviderError("osrm", "route had no geometry")
    return RouteOption(
        points=tuple(points), length_mi=length_mi, duration_s=duration_s, time_profile=profile
    )
