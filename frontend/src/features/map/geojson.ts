import type { FeatureCollection, LineString, Point } from "geojson";

import type { Plan } from "../../shared/api/types";
import { RISK_LABEL } from "../../shared/lib/risk";
import { elapsedAtHour, positionAt } from "../forecast/timeline";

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

export function trucksCollection(
  plan: Plan,
  heatmapStart: string,
  hour: number,
): FeatureCollection<Point> {
  const elapsed = elapsedAtHour(heatmapStart, plan.departure_at, hour);
  return {
    type: "FeatureCollection",
    features: plan.routes.map((r) => {
      const pos = positionAt(r.geometry, r.elapsed_s, elapsed);
      return {
        type: "Feature",
        properties: { routeId: r.id, letter: r.label.slice(-1), status: pos.status },
        geometry: { type: "Point", coordinates: pos.lngLat },
      };
    }),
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
