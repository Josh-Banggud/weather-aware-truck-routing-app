"""Builds provider instances from Django settings (the only place that reads them)."""

from __future__ import annotations

from functools import cache
from typing import Any

import httpx
from django.conf import settings
from django.core.cache import cache as django_cache

from integrations.geocoding.providers import (
    GeocodingProvider,
    OpenMeteoGeocoding,
    TomTomGeocoding,
)
from integrations.http import make_client
from integrations.routing.base import RoutingProvider
from integrations.routing.osrm import OsrmRouting
from integrations.routing.tomtom import TomTomRouting
from integrations.weather.open_meteo import OpenMeteoWeather

WEATHER_CACHE_SECONDS = 3 * 60 * 60  # forecasts change slowly; reuse saves free-tier API calls


@cache
def _client() -> httpx.Client:
    return make_client(settings.HTTP_TIMEOUT_SECONDS)


def routing_provider() -> RoutingProvider:
    if settings.ROUTING_PROVIDER == "tomtom":
        return TomTomRouting(_client(), settings.TOMTOM_API_KEY)
    return OsrmRouting(_client(), settings.OSRM_BASE_URL)


def geocoding_provider() -> GeocodingProvider:
    if settings.GEOCODING_PROVIDER == "tomtom":
        return TomTomGeocoding(_client(), settings.TOMTOM_API_KEY)
    return OpenMeteoGeocoding(_client())


def _cache_set(key: str, value: Any) -> None:
    django_cache.set(key, value, WEATHER_CACHE_SECONDS)


def weather_provider() -> OpenMeteoWeather:
    return OpenMeteoWeather(
        _client(), settings.OPEN_METEO_BASE_URL, cache=(django_cache.get, _cache_set)
    )
