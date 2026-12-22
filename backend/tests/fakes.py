"""In-memory providers so service and API tests never touch the network."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from datetime import UTC, date, datetime

from domain.forecast import HourlyForecast
from domain.geo import LatLon, cumulative_distances_mi
from domain.sampling import TimeProfile
from integrations.routing.base import RouteOption


def straight_route(points: list[LatLon], mph: float = 55.0) -> RouteOption:
    length = cumulative_distances_mi(points)[-1]
    duration = length / mph * 3600
    return RouteOption(
        points=tuple(points),
        length_mi=length,
        duration_s=duration,
        time_profile=TimeProfile.linear(length, duration),
    )


class FakeRouting:
    name = "fake"
    truck_profile = True

    def __init__(self, routes: list[RouteOption], detour: RouteOption | None = None) -> None:
        self._routes = routes
        self._detour = detour
        self.via_calls = 0

    def routes(self, *args: object, **kwargs: object) -> list[RouteOption]:
        return self._routes

    def route_via(self, *args: object, **kwargs: object) -> RouteOption | None:
        self.via_calls += 1
        return self._detour


WeatherFn = Callable[[LatLon, datetime], tuple[float, float, float]]


class FakeWeather:
    """`fn(location, hour) -> (wind_mph, rain_in_hr, snow_in_hr)`."""

    name = "fake-weather"

    def __init__(self, fn: WeatherFn) -> None:
        self._fn = fn

    def hourly(
        self, locations: Iterable[LatLon], start: date, end: date
    ) -> dict[LatLon, HourlyForecast]:
        t0 = datetime(start.year, start.month, start.day, tzinfo=UTC)
        hours = ((end - start).days + 1) * 24
        out = {}
        for loc in dict.fromkeys(locations):
            rows = [self._fn(loc, t0.replace() + _h(i)) for i in range(hours)]
            out[loc] = HourlyForecast(
                start=t0,
                wind_mph=[r[0] for r in rows],
                gust_mph=[r[0] * 1.3 for r in rows],
                rain_in_hr=[r[1] for r in rows],
                snow_in_hr=[r[2] for r in rows],
            )
        return out


def _h(i: int):  # type: ignore[no-untyped-def]
    from datetime import timedelta

    return timedelta(hours=i)
