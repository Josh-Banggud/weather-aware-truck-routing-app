"""Shared HTTP client and error types for third-party providers."""

from __future__ import annotations

import logging
from typing import Any

import httpx

logger = logging.getLogger(__name__)

USER_AGENT = "weather-aware-truck-routing/1.0"


class ProviderError(Exception):
    """A third-party API failed or returned something unusable."""

    def __init__(self, provider: str, message: str, status: int | None = None) -> None:
        super().__init__(f"{provider}: {message}")
        self.provider = provider
        self.message = message
        self.status = status


class NoRouteError(ProviderError):
    """The provider answered, but found no drivable route."""


def make_client(timeout_s: float) -> httpx.Client:
    return httpx.Client(
        timeout=httpx.Timeout(timeout_s, connect=min(5.0, timeout_s)),
        headers={"User-Agent": USER_AGENT},
        limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
        follow_redirects=True,
    )


def request_json(
    client: httpx.Client,
    provider: str,
    method: str,
    url: str,
    *,
    params: dict[str, Any] | None = None,
    json: Any = None,
) -> Any:
    try:
        response = client.request(method, url, params=params, json=json)
    except httpx.TimeoutException as exc:
        raise ProviderError(provider, "request timed out") from exc
    except httpx.HTTPError as exc:
        raise ProviderError(provider, f"network error: {exc.__class__.__name__}") from exc

    if response.status_code >= 400:
        detail = response.text[:300]
        logger.warning("%s returned %s: %s", provider, response.status_code, detail)
        raise ProviderError(
            provider, f"HTTP {response.status_code}: {detail}", response.status_code
        )
    try:
        return response.json()
    except ValueError as exc:
        raise ProviderError(provider, "response was not valid JSON") from exc
