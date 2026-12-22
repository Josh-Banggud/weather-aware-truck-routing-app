/**
 * Ties the forecast slider's clock time to positions along each route.
 *
 * Slider hour h means the moment `heatmapStart + h hours` (the heatmap starts at
 * the departure time rounded down to the hour). The truck marker shows where
 * the truck would be at that moment, using the route's own elapsed-time profile.
 */

export type TruckStatus = "not_departed" | "en_route" | "arrived";

export interface TruckPosition {
  lngLat: [number, number];
  status: TruckStatus;
}

const HOUR_MS = 3_600_000;

export function sliderMoment(heatmapStartIso: string, hour: number): Date {
  return new Date(new Date(heatmapStartIso).getTime() + hour * HOUR_MS);
}

/** Seconds since departure at slider `hour` (negative before departure). */
export function elapsedAtHour(heatmapStartIso: string, departureIso: string, hour: number): number {
  return (sliderMoment(heatmapStartIso, hour).getTime() - new Date(departureIso).getTime()) / 1000;
}

/**
 * Position at `elapsedS` seconds after departure, interpolated between the
 * geometry vertices (which carry elapsed seconds from the backend).
 */
export function positionAt(
  geometry: number[][],
  elapsed: number[],
  elapsedS: number,
): TruckPosition {
  const last = geometry.length - 1;
  if (elapsedS <= 0) return { lngLat: toPair(geometry[0]), status: "not_departed" };
  if (elapsedS >= elapsed[last]) return { lngLat: toPair(geometry[last]), status: "arrived" };

  // Binary search for the segment containing elapsedS.
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (elapsed[mid] <= elapsedS) lo = mid;
    else hi = mid;
  }
  const span = elapsed[hi] - elapsed[lo];
  const t = span > 0 ? (elapsedS - elapsed[lo]) / span : 0;
  const [x0, y0] = geometry[lo];
  const [x1, y1] = geometry[hi];
  return { lngLat: [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t], status: "en_route" };
}

function toPair(p: number[]): [number, number] {
  return [p[0], p[1]];
}
