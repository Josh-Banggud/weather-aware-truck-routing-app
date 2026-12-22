"""Adapter parsing against recorded-shape responses (HTTP mocked with respx)."""

from datetime import UTC, date, datetime, timedelta

import httpx
import pytest
import respx

from integrations.http import NoRouteError, make_client
from integrations.routing.osrm import OsrmRouting
from integrations.routing.tomtom import TomTomRouting
from integrations.weather.open_meteo import OpenMeteoWeather

FUTURE = datetime.now(UTC) + timedelta(days=1)


@respx.mock
def test_tomtom_parses_route_and_time_profile() -> None:
    route = respx.get(url__startswith="https://api.tomtom.com/routing/1/calculateRoute/").mock(
        return_value=httpx.Response(
            200,
            json={
                "routes": [
                    {
                        "summary": {
                            "lengthInMeters": 16093.44,
                            "travelTimeInSeconds": 900,
                            "trafficDelayInSeconds": 60,
                        },
                        "legs": [
                            {
                                "points": [
                                    {"latitude": 40.0, "longitude": -105.0},
                                    {"latitude": 40.1, "longitude": -105.0},
                                ]
                            }
                        ],
                        "guidance": {
                            "instructions": [
                                {"routeOffsetInMeters": 0, "travelTimeInSeconds": 0},
                                {"routeOffsetInMeters": 8046.72, "travelTimeInSeconds": 600},
                                {"routeOffsetInMeters": 16093.44, "travelTimeInSeconds": 900},
                            ]
                        },
                    }
                ]
            },
        )
    )
    tt = TomTomRouting(make_client(5), "KEY")
    [r] = tt.routes((40.0, -105.0), (40.1, -105.0), FUTURE, 44_000, max_alternatives=2)

    params = route.calls.last.request.url.params
    assert params["travelMode"] == "truck"
    assert params["vehicleWeight"] == str(round(44_000 * 0.45359237))
    assert params["maxAlternatives"] == "2"
    assert r.length_mi == pytest.approx(10)
    assert r.time_profile.elapsed_at(5) == pytest.approx(600)  # slow first half
    assert r.traffic_delay_s == 60


@respx.mock
def test_tomtom_no_route() -> None:
    respx.get(url__startswith="https://api.tomtom.com/").mock(
        return_value=httpx.Response(400, json={"error": {"description": "NO_ROUTE_FOUND"}})
    )
    with pytest.raises(NoRouteError):
        TomTomRouting(make_client(5), "KEY").routes((0, 0), (1, 1), FUTURE, 0, 2)


@respx.mock
def test_osrm_builds_time_profile_from_annotations() -> None:
    respx.get(url__startswith="https://osrm.test/route/v1/driving/").mock(
        return_value=httpx.Response(
            200,
            json={
                "code": "Ok",
                "routes": [
                    {
                        "distance": 3218.688,
                        "duration": 300,
                        "geometry": {"coordinates": [[-105, 40], [-105, 40.01], [-105, 40.03]]},
                        "legs": [
                            {
                                "annotation": {
                                    "distance": [1609.344, 1609.344],
                                    "duration": [200, 100],
                                }
                            }
                        ],
                    }
                ],
            },
        )
    )
    [r] = OsrmRouting(make_client(5), "https://osrm.test").routes(
        (40, -105), (40.03, -105), FUTURE, 0, 2
    )
    assert r.points[0] == (40, -105)
    assert r.time_profile.elapsed_at(1) == pytest.approx(200)


@respx.mock
def test_open_meteo_converts_units_and_caches() -> None:
    hourly = {
        "time": [1798070400, 1798074000],
        "wind_speed_10m": [16.09344, 80.4672],  # km/h → 10 and 50 mph
        "wind_gusts_10m": [None, 96.56064],
        "rain": [2.54, 0.0],  # mm → 0.1 in
        "showers": [2.54, None],
        "snowfall": [0.0, 5.08],  # cm → 2 in
    }
    api = respx.get(url__startswith="https://om.test/v1/forecast").mock(
        return_value=httpx.Response(200, json=[{"hourly": hourly}, {"hourly": hourly}])
    )
    store: dict[str, object] = {}
    om = OpenMeteoWeather(make_client(5), "https://om.test", cache=(store.get, store.__setitem__))
    locs = [(40.0, -105.0), (41.0, -105.0)]
    out = om.hourly(locs, date(2026, 12, 23), date(2026, 12, 25))
    fc = out[locs[0]]
    assert fc.wind_mph[1] == pytest.approx(50)
    assert fc.gust_mph[0] == 0  # null → 0
    assert fc.rain_in_hr[0] == pytest.approx(0.2)  # rain + showers
    assert fc.snow_in_hr[1] == pytest.approx(2.0)

    om.hourly(locs, date(2026, 12, 23), date(2026, 12, 25))
    assert api.call_count == 1  # second call served from cache
