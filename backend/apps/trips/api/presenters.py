"""Turn service results into the JSON shapes described in `serializers.py`."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from domain.risk import RiskLevel

from ..services.heatmap import Heatmap
from ..services.planner import CheckpointResult, Location, PlannedRoute, TripPlan


def _place(loc: Location) -> dict[str, Any]:
    return {"label": loc.label, "lat": loc.lat, "lon": loc.lon}


def _checkpoint(r: CheckpointResult) -> dict[str, Any]:
    cp, w, a = r.checkpoint, r.weather, r.assessment
    return {
        "index": cp.index,
        "distance_mi": round(cp.distance_mi, 1),
        "lat": round(cp.position[0], 5),
        "lon": round(cp.position[1], 5),
        "eta": cp.eta,
        "elapsed_s": round(cp.elapsed_s),
        "segment_mi": round(cp.segment_mi, 2),
        "risk": a.level.key if a else "unknown",
        "reasons": list(a.reasons) if a else [],
        "weather": None
        if w is None
        else {
            "wind_mph": round(w.wind_mph, 1),
            "gust_mph": round(w.gust_mph, 1),
            "rain_in_hr": round(w.rain_in_hr, 3),
            "snow_in_hr": round(w.snow_in_hr, 3),
        },
    }


def _route(r: PlannedRoute, plan: TripPlan) -> dict[str, Any]:
    s = r.summary
    return {
        "id": r.id,
        "label": r.label,
        "source": r.source,
        "distance_mi": round(r.option.length_mi, 1),
        "duration_s": round(r.option.duration_s),
        "traffic_delay_s": round(r.option.traffic_delay_s),
        "arrival": plan.request.departure + timedelta(seconds=r.option.duration_s),
        "geometry": [[lon, lat] for lat, lon in r.display_points],
        "elapsed_s": list(r.display_elapsed_s),
        "summary": {
            "miles_by_level": {lvl.key: round(s.miles_by_level[lvl], 1) for lvl in RiskLevel},
            "unknown_mi": round(s.unknown_mi, 1),
            "avg_risk": round(s.avg_risk, 2),
            "max_risk": s.max_level.key,
        },
        "checkpoints": [_checkpoint(c) for c in r.checkpoints],
    }


def plan_payload(plan: TripPlan) -> dict[str, Any]:
    req, rec = plan.request, plan.recommendation
    return {
        "plan_id": plan.plan_id,
        "origin": _place(req.origin),
        "destination": _place(req.destination),
        "departure_at": req.departure,
        "load_lb": req.load_lb,
        "interval_mi": req.interval_mi,
        "routing_provider": plan.routing_provider,
        "truck_profile": plan.truck_profile,
        "routes": [_route(r, plan) for r in plan.routes],
        "recommendation": {
            "route_id": rec.route_id,
            "ranking": list(rec.ranking),
            "summary": rec.summary,
            "comparisons": rec.comparisons,
            "all_routes_blocked": rec.all_routes_blocked,
        },
        "warnings": list(plan.warnings),
    }


def heatmap_payload(plan_id: str, heatmap: Heatmap) -> dict[str, Any]:
    return {
        "plan_id": plan_id,
        "start": heatmap.start,
        "hours": heatmap.hours,
        "spacing_deg": heatmap.spacing_deg,
        "points": [[lon, lat] for lat, lon in heatmap.points],
        "center": [heatmap.center[1], heatmap.center[0]],
        "radius_mi": heatmap.radius_mi,
        "scores": [list(row) for row in heatmap.scores],
    }
