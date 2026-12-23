import type { FeatureCollection, LineString, Point } from "geojson";

import type { Plan } from "../../shared/api/types";
import { RISK_LABEL } from "../../shared/lib/risk";

export function routesCollection(plan: Plan): FeatureCollection<LineString> {
  return {
    type: "FeatureCollection",
    features: plan.routes.map((r) => ({
      type: "Feature",
      id: r.id,
      properties: { id: r.id, recommended: r.id === plan.recommendation.route_id },
      geometry: { type: "LineString", coordinates: r.geometry },
    })),
  };
}

export function checkpointsCollection(plan: Plan): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: plan.routes.flatMap((r) =>
      r.checkpoints.map((cp) => ({
        type: "Feature" as const,
        properties: {
          routeId: r.id,
          index: cp.index,
          risk: cp.risk,
          riskLabel: RISK_LABEL[cp.risk],
        },
        geometry: { type: "Point" as const, coordinates: [cp.lon, cp.lat] },
      })),
    ),
  };
}

export function planBounds(plan: Plan): [[number, number], [number, number]] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of plan.routes) {
    for (const [x, y] of r.geometry) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return [
    [minX, minY],
    [maxX, maxY],
  ];
}
