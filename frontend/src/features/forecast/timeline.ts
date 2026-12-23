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
  /** Compass heading of travel in degrees (0 = north), for rotating the marker. */
  bearing: number;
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
export function positionAt(geometry: number[][], elapsed: number[], elapsedS: number): TruckPosition {
  const last = geometry.length - 1;
  if (elapsedS <= 0) {
    return { lngLat: toPair(geometry[0]), status: "not_departed", bearing: bearing(geometry[0], geometry[1]) };
  }
  if (elapsedS >= elapsed[last]) {
    return {
      lngLat: toPair(geometry[last]),
      status: "arrived",
      bearing: bearing(geometry[last - 1], geometry[last]),
    };
  }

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
  return {
    lngLat: [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t],
    status: "en_route",
    bearing: bearing(geometry[lo], geometry[hi]),
  };
}

/** Miles driven after `elapsedS`, interpolated between checkpoints (which carry both). */
export function milesAt(checkpoints: Array<{ elapsed_s: number; distance_mi: number }>, elapsedS: number): number {
  if (checkpoints.length === 0 || elapsedS <= 0) return 0;
  const last = checkpoints[checkpoints.length - 1];
  if (elapsedS >= last.elapsed_s) return last.distance_mi;
  for (let i = 1; i < checkpoints.length; i++) {
    const b = checkpoints[i];
    if (b.elapsed_s >= elapsedS) {
      const a = checkpoints[i - 1];
      const span = b.elapsed_s - a.elapsed_s;
      return a.distance_mi + (span > 0 ? ((elapsedS - a.elapsed_s) / span) * (b.distance_mi - a.distance_mi) : 0);
    }
  }
  return last.distance_mi;
}

function bearing(a: number[] | undefined, b: number[] | undefined): number {
  if (!a || !b) return 0;
  const toRad = Math.PI / 180;
  const [lon1, lat1] = [a[0] * toRad, a[1] * toRad];
  const [lon2, lat2] = [b[0] * toRad, b[1] * toRad];
  const y = Math.sin(lon2 - lon1) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lon2 - lon1);
  return ((Math.atan2(y, x) / toRad) + 360) % 360;
}

function toPair(p: number[]): [number, number] {
  return [p[0], p[1]];
}
