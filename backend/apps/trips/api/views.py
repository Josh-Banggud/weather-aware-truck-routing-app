from __future__ import annotations

import hashlib
from datetime import datetime

from django.core.cache import cache
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from ..services import providers
from ..services.heatmap import build_heatmap
from ..services.planner import Location, TripRequest, plan_trip
from .presenters import heatmap_payload, plan_payload
from .serializers import (
    ErrorSerializer,
    GeocodeQuerySerializer,
    HeatmapResponseSerializer,
    PlaceSerializer,
    PlanResponseSerializer,
    PlanTripSerializer,
)

PLAN_CACHE_SECONDS = 2 * 60 * 60
GEOCODE_CACHE_SECONDS = 24 * 60 * 60


def _plan_cache_key(plan_id: str) -> str:
    return f"plan:{plan_id}"


class HealthView(APIView):
    throttle_classes = ()

    @extend_schema(responses={200: None}, summary="Liveness check (used by the uptime pinger)")
    def get(self, request: Request) -> Response:
        return Response({"status": "ok"})


class GeocodeView(APIView):
    @extend_schema(
        parameters=[GeocodeQuerySerializer],
        responses={200: PlaceSerializer(many=True), 502: ErrorSerializer},
        summary="Search places for origin/destination autocomplete",
    )
    def get(self, request: Request) -> Response:
        query = GeocodeQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        q, limit = query.validated_data["q"].strip(), query.validated_data["limit"]

        # Hash the query so cache keys never contain spaces or other unsafe characters.
        key = f"geocode:{hashlib.sha1(q.lower().encode()).hexdigest()}:{limit}"
        places = cache.get(key)
        if places is None:
            found = providers.geocoding_provider().search(q, limit)
            places = [{"label": p.label, "lat": p.lat, "lon": p.lon} for p in found]
            cache.set(key, places, GEOCODE_CACHE_SECONDS)
        return Response(PlaceSerializer(places, many=True).data)


class PlanTripView(APIView):
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "plan"

    @extend_schema(
        request=PlanTripSerializer,
        responses={
            200: PlanResponseSerializer,
            400: ErrorSerializer,
            422: ErrorSerializer,
            502: ErrorSerializer,
        },
        summary="Plan up to 3 truck routes and score them by forecast weather risk",
    )
    def post(self, request: Request) -> Response:
        body = PlanTripSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data
        trip = TripRequest(
            origin=Location(**data["origin"]),
            destination=Location(**data["destination"]),
            departure=data["departure_at"],
            load_lb=data["load_lb"],
            interval_mi=int(data["interval_mi"]),
        )
        plan = plan_trip(trip, providers.routing_provider(), providers.weather_provider())

        # Keep what the heatmap endpoint needs, keyed by plan_id.
        cache.set(
            _plan_cache_key(plan.plan_id),
            {
                "routes": [list(r.display_points) for r in plan.routes],
                "departure": trip.departure.isoformat(),
                "load_lb": trip.load_lb,
            },
            PLAN_CACHE_SECONDS,
        )
        return Response(PlanResponseSerializer(plan_payload(plan)).data, status=status.HTTP_200_OK)


class HeatmapView(APIView):
    @extend_schema(
        parameters=[OpenApiParameter("plan_id", str, OpenApiParameter.PATH)],
        responses={200: HeatmapResponseSerializer, 404: ErrorSerializer, 502: ErrorSerializer},
        summary="Hourly weather severity grid for a circle around the trip (0–48 h)",
    )
    def get(self, request: Request, plan_id: str) -> Response:
        stored = cache.get(_plan_cache_key(plan_id))
        if stored is None:
            raise NotFound("This trip plan has expired. Please plan the trip again.")

        heatmap_key = f"heatmap:{plan_id}"
        payload = cache.get(heatmap_key)
        if payload is None:
            heatmap = build_heatmap(
                stored["routes"],
                datetime.fromisoformat(stored["departure"]),
                stored["load_lb"],
                providers.weather_provider(),
            )
            payload = HeatmapResponseSerializer(heatmap_payload(plan_id, heatmap)).data
            cache.set(heatmap_key, payload, PLAN_CACHE_SECONDS)
        return Response(payload)
