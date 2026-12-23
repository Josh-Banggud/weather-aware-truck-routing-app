"""Request validation and response shapes.

Response serializers are used to render output *and* to generate the OpenAPI
schema, from which the frontend's TypeScript types are generated.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from rest_framework import serializers

from domain.geo import haversine_mi
from domain.risk import RiskLevel
from domain.sampling import ALLOWED_INTERVALS_MI

MAX_LOAD_LB = 150_000
MAX_DAYS_AHEAD = 14
PAST_GRACE = timedelta(hours=1)
RISK_KEYS = [level.key for level in RiskLevel]
CHECKPOINT_RISK_KEYS = [*RISK_KEYS, "unknown"]


# --- Requests -------------------------------------------------------------------


class LocationSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=200)
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)


class PlanTripSerializer(serializers.Serializer):
    origin = LocationSerializer()
    destination = LocationSerializer()
    departure_at = serializers.DateTimeField(
        help_text="ISO 8601 with a UTC offset, e.g. 2026-12-23T08:00:00-07:00."
    )
    load_lb = serializers.FloatField(min_value=0, max_value=MAX_LOAD_LB)
    interval_mi = serializers.ChoiceField(choices=ALLOWED_INTERVALS_MI, default=25)

    def validate_departure_at(self, value: datetime) -> datetime:
        now = datetime.now(UTC)
        if value < now - PAST_GRACE:
            raise serializers.ValidationError("Departure can't be in the past.")
        if value > now + timedelta(days=MAX_DAYS_AHEAD):
            raise serializers.ValidationError(
                f"Departure must be within {MAX_DAYS_AHEAD} days; forecasts don't reach further."
            )
        return max(value, now).astimezone(UTC)

    def validate(self, attrs: dict) -> dict:
        o, d = attrs["origin"], attrs["destination"]
        if haversine_mi((o["lat"], o["lon"]), (d["lat"], d["lon"])) < 1:
            raise serializers.ValidationError("Origin and destination are the same place.")
        return attrs


class GeocodeQuerySerializer(serializers.Serializer):
    q = serializers.CharField(min_length=2, max_length=120)
    limit = serializers.IntegerField(min_value=1, max_value=10, default=6)


# --- Responses ------------------------------------------------------------------


class PlaceSerializer(serializers.Serializer):
    label = serializers.CharField()
    lat = serializers.FloatField()
    lon = serializers.FloatField()


class WeatherSerializer(serializers.Serializer):
    wind_mph = serializers.FloatField()
    gust_mph = serializers.FloatField()
    rain_in_hr = serializers.FloatField()
    snow_in_hr = serializers.FloatField()


class CheckpointSerializer(serializers.Serializer):
    index = serializers.IntegerField()
    distance_mi = serializers.FloatField()
    lat = serializers.FloatField()
    lon = serializers.FloatField()
    eta = serializers.DateTimeField()
    elapsed_s = serializers.IntegerField()
    segment_mi = serializers.FloatField()
    risk = serializers.ChoiceField(choices=CHECKPOINT_RISK_KEYS)
    reasons = serializers.ListField(child=serializers.CharField())
    weather = WeatherSerializer(allow_null=True)


class MilesByLevelSerializer(serializers.Serializer):
    low = serializers.FloatField()
    moderate = serializers.FloatField()
    high = serializers.FloatField()
    severe = serializers.FloatField()
    no_travel = serializers.FloatField()


class RouteSummarySerializer(serializers.Serializer):
    miles_by_level = MilesByLevelSerializer()
    unknown_mi = serializers.FloatField()
    avg_risk = serializers.FloatField()
    max_risk = serializers.ChoiceField(choices=RISK_KEYS)


class RouteSerializer(serializers.Serializer):
    id = serializers.CharField()
    label = serializers.CharField()
    source = serializers.ChoiceField(choices=["provider", "detour"])
    distance_mi = serializers.FloatField()
    duration_s = serializers.IntegerField()
    traffic_delay_s = serializers.IntegerField()
    arrival = serializers.DateTimeField()
    geometry = serializers.ListField(
        child=serializers.ListField(child=serializers.FloatField(), min_length=2, max_length=2),
        help_text="[lon, lat] pairs (GeoJSON order).",
    )
    elapsed_s = serializers.ListField(
        child=serializers.IntegerField(),
        help_text="Seconds from departure at each geometry vertex.",
    )
    summary = RouteSummarySerializer()
    checkpoints = CheckpointSerializer(many=True)


class RecommendationSerializer(serializers.Serializer):
    route_id = serializers.CharField()
    ranking = serializers.ListField(child=serializers.CharField())
    summary = serializers.CharField()
    comparisons = serializers.DictField(child=serializers.CharField())
    all_routes_blocked = serializers.BooleanField()


class PlanResponseSerializer(serializers.Serializer):
    plan_id = serializers.CharField()
    origin = PlaceSerializer()
    destination = PlaceSerializer()
    departure_at = serializers.DateTimeField()
    load_lb = serializers.FloatField()
    interval_mi = serializers.IntegerField()
    routing_provider = serializers.CharField()
    truck_profile = serializers.BooleanField()
    routes = RouteSerializer(many=True)
    recommendation = RecommendationSerializer()
    warnings = serializers.ListField(child=serializers.CharField())


class HeatmapResponseSerializer(serializers.Serializer):
    plan_id = serializers.CharField()
    start = serializers.DateTimeField()
    hours = serializers.IntegerField(help_text="Number of hourly frames (0 h … 48 h).")
    spacing_deg = serializers.FloatField()
    points = serializers.ListField(
        child=serializers.ListField(child=serializers.FloatField(), min_length=2, max_length=2),
        help_text="[lon, lat] pairs.",
    )
    center = serializers.ListField(
        child=serializers.FloatField(),
        min_length=2,
        max_length=2,
        help_text="[lon, lat] of the circle the grid covers.",
    )
    radius_mi = serializers.FloatField(help_text="Radius of the covered circle in miles.")
    scores = serializers.ListField(
        child=serializers.ListField(child=serializers.IntegerField()),
        help_text="scores[point][hour]: severity 0–40 (risk level × 10), −1 = no data.",
    )


class ErrorSerializer(serializers.Serializer):
    detail = serializers.CharField()
    code = serializers.CharField()
