from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.trips.services import providers
from integrations.http import ProviderError
from tests.fakes import FakeRouting, FakeWeather, straight_route

# Three clearly different corridors from Denver-ish to the north.
WEST = [(39.7, -105.0), (40.5, -105.6), (41.3, -105.0)]
MIDDLE = [(39.7, -105.0), (40.5, -105.0), (41.3, -105.0)]
EAST = [(39.7, -105.0), (40.5, -104.4), (41.3, -105.0)]


def windy_west(loc: tuple[float, float], _t: datetime) -> tuple[float, float, float]:
    """Severe wind on the western corridor, calm elsewhere."""
    return (50.0 if loc[1] < -105.3 else 10.0, 0.0, 0.0)


@pytest.fixture(autouse=True)
def _clear_cache() -> None:
    cache.clear()


@pytest.fixture
def fake_providers(monkeypatch: pytest.MonkeyPatch) -> FakeRouting:
    # The western route is fastest, so a pure time-based pick would choose it.
    routing = FakeRouting(
        [straight_route(WEST, mph=65), straight_route(MIDDLE, mph=50), straight_route(EAST)]
    )
    monkeypatch.setattr(providers, "routing_provider", lambda: routing)
    monkeypatch.setattr(providers, "weather_provider", lambda: FakeWeather(windy_west))
    return routing


def plan_body(**overrides: Any) -> dict[str, Any]:
    body = {
        "origin": {"label": "Denver", "lat": 39.7, "lon": -105.0},
        "destination": {"label": "Cheyenne", "lat": 41.3, "lon": -105.0},
        "departure_at": (datetime.now(UTC) + timedelta(hours=3)).isoformat(),
        "load_lb": 20_000,
        "interval_mi": 10,
    }
    body.update(overrides)
    return body


@pytest.mark.usefixtures("fake_providers")
class TestPlan:
    def test_recommends_the_route_avoiding_severe_wind(self) -> None:
        res = APIClient().post("/api/trips/plan/", plan_body(), format="json")
        assert res.status_code == 200, res.json()
        data = res.json()
        assert [r["label"] for r in data["routes"]] == ["Route A", "Route B", "Route C"]
        west = data["routes"][0]
        assert west["summary"]["miles_by_level"]["severe"] > 0
        assert data["recommendation"]["route_id"] != west["id"]
        assert "fewer Severe-risk miles" in data["recommendation"]["comparisons"][west["id"]]

    def test_heavy_load_turns_severe_wind_into_no_travel(self) -> None:
        res = APIClient().post("/api/trips/plan/", plan_body(load_lb=35_000), format="json")
        west = res.json()["routes"][0]
        assert west["summary"]["miles_by_level"]["no_travel"] > 0
        assert any(cp["risk"] == "no_travel" for cp in west["checkpoints"])

    def test_checkpoints_have_eta_and_weather(self) -> None:
        data = APIClient().post("/api/trips/plan/", plan_body(), format="json").json()
        cps = data["routes"][1]["checkpoints"]
        etas = [datetime.fromisoformat(c["eta"]) for c in cps]
        assert etas == sorted(etas)
        assert all(c["weather"] is not None for c in cps)
        assert cps[0]["distance_mi"] == 0

    def test_heatmap_for_a_plan(self) -> None:
        client = APIClient()
        plan = client.post("/api/trips/plan/", plan_body(), format="json").json()
        res = client.get(f"/api/trips/{plan['plan_id']}/heatmap/")
        assert res.status_code == 200
        hm = res.json()
        assert hm["hours"] == 49
        assert len(hm["scores"]) == len(hm["points"]) > 0
        assert all(len(row) == 49 for row in hm["scores"])
        assert max(max(row) for row in hm["scores"]) >= 30  # the severe-wind corridor


class TestValidation:
    def test_past_departure_is_rejected(self) -> None:
        past = (datetime.now(UTC) - timedelta(days=1)).isoformat()
        res = APIClient().post("/api/trips/plan/", plan_body(departure_at=past), format="json")
        assert res.status_code == 400
        assert res.json()["code"] == "invalid"
        assert "departure_at" in res.json()["fields"]

    def test_interval_must_be_10_25_or_50(self) -> None:
        res = APIClient().post("/api/trips/plan/", plan_body(interval_mi=15), format="json")
        assert res.status_code == 400

    def test_same_origin_and_destination(self) -> None:
        body = plan_body(destination={"label": "Denver", "lat": 39.7, "lon": -105.0})
        assert APIClient().post("/api/trips/plan/", body, format="json").status_code == 400


def test_unknown_plan_heatmap_is_404() -> None:
    res = APIClient().get("/api/trips/does-not-exist/heatmap/")
    assert res.status_code == 404
    assert "expired" in res.json()["detail"]


def test_provider_failure_is_502(monkeypatch: pytest.MonkeyPatch) -> None:
    class Down(FakeRouting):
        def routes(self, *a: object, **k: object) -> list:  # type: ignore[override]
            raise ProviderError("tomtom", "HTTP 503", 503)

    monkeypatch.setattr(providers, "routing_provider", lambda: Down([]))
    monkeypatch.setattr(providers, "weather_provider", lambda: FakeWeather(windy_west))
    res = APIClient().post("/api/trips/plan/", plan_body(), format="json")
    assert res.status_code == 502
    assert res.json()["code"] == "provider_unavailable"


def test_health() -> None:
    assert APIClient().get("/api/health/").json() == {"status": "ok"}


def test_provider_rate_limit_is_503_with_clear_message(monkeypatch: pytest.MonkeyPatch) -> None:
    class Limited(FakeWeather):
        def hourly(self, *a: object, **k: object) -> dict:  # type: ignore[override]
            raise ProviderError("open-meteo", "HTTP 429: Daily API request limit exceeded", 429)

    monkeypatch.setattr(
        providers,
        "routing_provider",
        lambda: FakeRouting([straight_route(WEST), straight_route(MIDDLE), straight_route(EAST)]),
    )
    monkeypatch.setattr(providers, "weather_provider", lambda: Limited(windy_west))
    res = APIClient().post("/api/trips/plan/", plan_body(), format="json")
    assert res.status_code == 503
    assert res.json()["code"] == "provider_rate_limited"
    assert "limit" in res.json()["detail"]
    assert res["Retry-After"] == "3600"
