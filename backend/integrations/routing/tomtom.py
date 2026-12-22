"""TomTom Routing API (truck mode).

Docs: https://developer.tomtom.com/routing-api/documentation/routing/calculate-route
Uses travelMode=truck with the vehicle's gross weight, so roads with weight
restrictions are avoided, and traffic-aware travel times for the departure time.
Elapsed time along the route comes from guidance instructions, each of which
carries its offset from the start in metres and in seconds.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from domain.geo import METERS_PER_MILE, LatLon
from domain.sampling import TimeProfile

from ..http import NoRouteError, ProviderError, request_json
from .base import RouteOption

BASE_URL = "https://api.tomtom.com/routing/1/calculateRoute"
KG_PER_LB = 0.45359237


class TomTomRouting:
    name = "tomtom"
    truck_profile = True

    def __init__(self, client: httpx.Client, api_key: str) -> None:
        if not api_key:
            raise ValueError("TomTom routing requires an API key")
        self._client = client
        self._key = api_key

    def _params(self, departure: datetime, load_lb: float, **extra: Any) -> dict[str, Any]:
        # TomTom rejects departAt in the past; within a minute of now, use "now".
        if departure <= datetime.now(UTC) + timedelta(minutes=1):
            depart_at = "now"
        else:
            depart_at = departure.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        return {
            "key": self._key,
            "travelMode": "truck",
            "vehicleCommercial": "true",
            "vehicleWeight": round(load_lb * KG_PER_LB),
            "routeType": "fastest",
            "traffic": "true",
            "departAt": depart_at,
            "instructionsType": "coded",
            **extra,
        }

    def _call(self, locations: list[LatLon], params: dict[str, Any]) -> list[RouteOption]:
        path = ":".join(f"{lat:.6f},{lon:.6f}" for lat, lon in locations)
        try:
            data = request_json(
                self._client, self.name, "GET", f"{BASE_URL}/{path}/json", params=params
            )
        except ProviderError as exc:
            # 400 with "NO_ROUTE_FOUND" / "MAP_MATCHING_FAILURE" means no drivable route.
            if exc.status == 400 and ("NO_ROUTE" in exc.message or "MAP_MATCHING" in exc.message):
                raise NoRouteError(self.name, "no truck route between these points", 400) from exc
            raise
        routes = data.get("routes") or []
        if not routes:
            raise NoRouteError(self.name, "no truck route between these points")
        return [_parse_route(r) for r in routes]

    def routes(
        self,
        origin: LatLon,
        destination: LatLon,
        departure: datetime,
        load_lb: float,
        max_alternatives: int,
    ) -> list[RouteOption]:
        params = self._params(departure, load_lb, maxAlternatives=max_alternatives)
        return self._call([origin, destination], params)

    def route_via(
        self,
        origin: LatLon,
        via: LatLon,
        destination: LatLon,
        departure: datetime,
        load_lb: float,
    ) -> RouteOption | None:
        try:
            route = self._call([origin, via, destination], self._params(departure, load_lb))[0]
        except NoRouteError:
            return None
        return RouteOption(
            points=route.points,
            length_mi=route.length_mi,
            duration_s=route.duration_s,
            time_profile=route.time_profile,
            traffic_delay_s=route.traffic_delay_s,
            via=via,
        )


def _parse_route(raw: dict[str, Any]) -> RouteOption:
    summary = raw["summary"]
    length_mi = summary["lengthInMeters"] / METERS_PER_MILE
    duration_s = float(summary["travelTimeInSeconds"])
    points: list[LatLon] = [
        (p["latitude"], p["longitude"])
        for leg in raw.get("legs", [])
        for p in leg.get("points", [])
    ]
    if len(points) < 2:
        raise ProviderError("tomtom", "route had no geometry")

    distances, elapsed = [0.0], [0.0]
    for ins in (raw.get("guidance") or {}).get("instructions", []):
        d = ins.get("routeOffsetInMeters")
        t = ins.get("travelTimeInSeconds")
        if d is None or t is None:
            continue
        d_mi = d / METERS_PER_MILE
        if d_mi > distances[-1] and t >= elapsed[-1]:
            distances.append(d_mi)
            elapsed.append(float(t))
    if distances[-1] < length_mi:
        distances.append(length_mi)
        elapsed.append(max(duration_s, elapsed[-1]))
    profile = (
        TimeProfile(tuple(distances), tuple(elapsed))
        if len(distances) >= 2
        else TimeProfile.linear(length_mi, duration_s)
    )
    return RouteOption(
        points=tuple(points),
        length_mi=length_mi,
        duration_s=duration_s,
        time_profile=profile,
        traffic_delay_s=float(summary.get("trafficDelayInSeconds", 0)),
    )
