"""Open-Meteo hourly forecasts for many locations at once.

Docs: https://open-meteo.com/en/docs
* Free, no key, for non-commercial use. Each location in a request counts as
  one API call against the free limits, so callers dedupe and snap
  coordinates, and results are cached per location and date range.
* Values are requested in the API's default metric units and converted here,
  so unit handling is explicit: km/h → mph, mm → in, cm of snow → in.
* "Rain" for the risk rules is `rain + showers` (Open-Meteo reports convective
  showers separately from large-scale rain).
* Hourly precipitation values are totals for the preceding hour (see
  `domain.forecast`).
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterable, Sequence
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime
from typing import Any

import httpx

from domain.forecast import HourlyForecast
from domain.geo import LatLon

from ..http import ProviderError, request_json

logger = logging.getLogger(__name__)

KMH_PER_MPH = 1.609344
MM_PER_IN = 25.4
CM_PER_IN = 2.54
HOURLY_VARS = "wind_speed_10m,wind_gusts_10m,rain,showers,snowfall"
CHUNK_SIZE = 100  # locations per request; keeps URLs well under server limits
MAX_FORECAST_DAYS = 16

Cache = tuple[Callable[[str], Any], Callable[[str, Any], None]]


class OpenMeteoWeather:
    name = "open-meteo"

    def __init__(
        self, client: httpx.Client, base_url: str, cache: Cache | None = None, workers: int = 4
    ) -> None:
        self._client = client
        self._base = base_url.rstrip("/")
        get, put = cache or (_no_cache_get, _no_cache_set)
        self._cache_get: Callable[[str], Any] = get
        self._cache_set: Callable[[str, Any], None] = put
        self._workers = workers

    def hourly(
        self, locations: Iterable[LatLon], start: date, end: date
    ) -> dict[LatLon, HourlyForecast]:
        """Hourly forecasts (UTC) from 00:00 on `start` to 23:00 on `end`, inclusive."""
        unique = list(dict.fromkeys(locations))
        result: dict[LatLon, HourlyForecast] = {}
        missing: list[LatLon] = []
        for loc in unique:
            cached = self._cache_get(_cache_key(loc, start, end))
            if cached is not None:
                result[loc] = cached
            else:
                missing.append(loc)

        chunks = [missing[i : i + CHUNK_SIZE] for i in range(0, len(missing), CHUNK_SIZE)]
        if chunks:
            with ThreadPoolExecutor(max_workers=min(self._workers, len(chunks))) as pool:
                for chunk, forecasts in zip(
                    chunks, pool.map(lambda c: self._fetch(c, start, end), chunks), strict=True
                ):
                    for loc, fc in zip(chunk, forecasts, strict=True):
                        result[loc] = fc
                        self._cache_set(_cache_key(loc, start, end), fc)
        logger.info(
            "open-meteo: %d locations (%d cached, %d fetched)",
            len(unique),
            len(unique) - len(missing),
            len(missing),
        )
        return result

    def _fetch(self, chunk: Sequence[LatLon], start: date, end: date) -> list[HourlyForecast]:
        params = {
            "latitude": ",".join(f"{lat:.4f}" for lat, _ in chunk),
            "longitude": ",".join(f"{lon:.4f}" for _, lon in chunk),
            "hourly": HOURLY_VARS,
            "timezone": "GMT",
            "timeformat": "unixtime",
            "start_date": start.isoformat(),
            "end_date": end.isoformat(),
        }
        data = request_json(
            self._client, self.name, "GET", f"{self._base}/v1/forecast", params=params
        )
        items = data if isinstance(data, list) else [data]
        if len(items) != len(chunk):
            raise ProviderError(self.name, f"expected {len(chunk)} locations, got {len(items)}")
        return [_parse(item) for item in items]


def _no_cache_get(_key: str) -> Any:
    return None


def _no_cache_set(_key: str, _value: Any) -> None:
    return None


def _cache_key(loc: LatLon, start: date, end: date) -> str:
    return f"om:{loc[0]:.4f}:{loc[1]:.4f}:{start.isoformat()}:{end.isoformat()}"


def _clean(values: Sequence[float | None] | None, n: int) -> list[float]:
    """Missing values (null) become 0, and series are padded to length n."""
    out = [0.0 if v is None else float(v) for v in (values or [])]
    return (out + [0.0] * n)[:n]


def _parse(item: dict[str, Any]) -> HourlyForecast:
    if item.get("error"):
        raise ProviderError("open-meteo", str(item.get("reason", "unknown error")))
    hourly = item.get("hourly") or {}
    times = hourly.get("time") or []
    if not times:
        raise ProviderError("open-meteo", "forecast had no hourly data")
    n = len(times)
    rain = _clean(hourly.get("rain"), n)
    showers = _clean(hourly.get("showers"), n)
    return HourlyForecast(
        start=datetime.fromtimestamp(times[0], tz=UTC),
        wind_mph=[v / KMH_PER_MPH for v in _clean(hourly.get("wind_speed_10m"), n)],
        gust_mph=[v / KMH_PER_MPH for v in _clean(hourly.get("wind_gusts_10m"), n)],
        rain_in_hr=[(r + s) / MM_PER_IN for r, s in zip(rain, showers, strict=True)],
        snow_in_hr=[v / CM_PER_IN for v in _clean(hourly.get("snowfall"), n)],
    )
