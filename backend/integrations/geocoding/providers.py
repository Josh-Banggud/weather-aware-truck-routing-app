"""Place search for the origin/destination autocomplete."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol
from urllib.parse import quote

import httpx

from ..http import request_json


@dataclass(frozen=True)
class Place:
    label: str
    lat: float
    lon: float


class GeocodingProvider(Protocol):
    name: str

    def search(self, query: str, limit: int) -> list[Place]: ...


class TomTomGeocoding:
    """TomTom Fuzzy Search with typeahead, limited to North America."""

    name = "tomtom"

    def __init__(self, client: httpx.Client, api_key: str) -> None:
        self._client = client
        self._key = api_key

    def search(self, query: str, limit: int) -> list[Place]:
        url = f"https://api.tomtom.com/search/2/search/{quote(query, safe='')}.json"
        params: dict[str, Any] = {
            "key": self._key,
            "limit": limit,
            "typeahead": "true",
            "countrySet": "US,CA,MX",
        }
        data = request_json(self._client, self.name, "GET", url, params=params)
        places = []
        for r in data.get("results", []):
            pos = r.get("position") or {}
            address = r.get("address") or {}
            name = (r.get("poi") or {}).get("name")
            label = address.get("freeformAddress", "")
            if name:
                label = f"{name}, {label}"
            if "lat" in pos and "lon" in pos and label:
                places.append(Place(label=label, lat=pos["lat"], lon=pos["lon"]))
        return places


class OpenMeteoGeocoding:
    """Keyless fallback: matches city / place names only (not street addresses)."""

    name = "open-meteo"

    def __init__(self, client: httpx.Client) -> None:
        self._client = client

    def search(self, query: str, limit: int) -> list[Place]:
        # The API matches names, so "Denver, CO" must be searched as "Denver".
        name = query.split(",")[0].strip()
        if len(name) < 2:
            return []
        data = request_json(
            self._client,
            self.name,
            "GET",
            "https://geocoding-api.open-meteo.com/v1/search",
            params={"name": name, "count": limit, "language": "en", "format": "json"},
        )
        places = []
        for r in data.get("results") or []:
            parts = [r.get("name"), r.get("admin1"), r.get("country_code")]
            places.append(
                Place(
                    label=", ".join(p for p in parts if p),
                    lat=r["latitude"],
                    lon=r["longitude"],
                )
            )
        return places
