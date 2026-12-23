"""Consistent error bodies: {"detail": str, "code": str} (+ "fields" for validation)."""

from __future__ import annotations

import logging
from typing import Any

from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler

from integrations.http import ProviderError

from ..services.planner import TripPlanningError

logger = logging.getLogger(__name__)


def api_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    if isinstance(exc, TripPlanningError):
        return Response(
            {"detail": str(exc), "code": "trip_not_plannable"},
            status=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )
    if isinstance(exc, ProviderError):
        logger.warning("Provider failure: %s", exc)
        if exc.status == status.HTTP_429_TOO_MANY_REQUESTS:
            return Response(
                {
                    "detail": f"The {exc.provider} service's free usage limit has been reached. "
                    "Please try again later.",
                    "code": "provider_rate_limited",
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
                headers={"Retry-After": "3600"},
            )
        return Response(
            {
                "detail": f"The {exc.provider} service is unavailable right now. Please try again.",
                "code": "provider_unavailable",
            },
            status=status.HTTP_502_BAD_GATEWAY,
        )

    response = exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, ValidationError):
        response.data = {
            "detail": _first_message(response.data),
            "code": "invalid",
            "fields": response.data,
        }
    elif isinstance(response.data, dict) and "detail" in response.data:
        response.data = {
            "detail": str(response.data["detail"]),
            "code": getattr(response.data["detail"], "code", "error"),
        }
    return response


def _first_message(data: Any) -> str:
    """Best single human-readable message from DRF's nested error structure."""
    if isinstance(data, dict):
        for value in data.values():
            return _first_message(value)
    if isinstance(data, list) and data:
        return _first_message(data[0])
    return str(data) if data else "Invalid request."
