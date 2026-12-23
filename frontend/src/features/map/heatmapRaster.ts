/**
 * Renders the trip heatmap as an image clipped to the circle the backend covered.
 *
 * The backend's grid points sit on a regular lat/lon lattice, so one hour of
 * scores fits in a tiny image, one pixel per grid point. That image is scaled up
 * with smoothing (so it reads as a continuous field) and clipped to the circle,
 * which gives the field a clean round edge; the map draws the circle's outline on
 * top. Each hour's frame is rendered once and cached; moving the slider only
 * swaps the image, which keeps scrubbing smooth.
 */
import type { Heatmap } from "../../shared/api/types";
import { HEAT_STOPS, heatColor } from "../../shared/lib/risk";

export type LonLat = [number, number];
export type Corners = [LonLat, LonLat, LonLat, LonLat];

export interface Lattice {
  cols: number;
  rows: number;
  /** Pixel index (row * cols + col) for each heatmap point, same order as `points`. */
  pixel: Int32Array;
  /** Image corners: top-left, top-right, bottom-right, bottom-left as [lon, lat]. */
  corners: Corners;
}

/** Longest side of the upscaled frame in pixels; enough for a smooth edge, small enough to cache 49 frames. */
const FRAME_PX = 512;
const EARTH_RADIUS_MI = 3958.8;

export function buildLattice(heatmap: Pick<Heatmap, "points" | "spacing_deg">): Lattice {
  const s = heatmap.spacing_deg;
  const lons = heatmap.points.map((p) => p[0]);
  const lats = heatmap.points.map((p) => p[1]);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const cols = Math.round((maxLon - minLon) / s) + 1;
  const rows = Math.round((maxLat - minLat) / s) + 1;

  const pixel = new Int32Array(heatmap.points.length);
  heatmap.points.forEach(([lon, lat], i) => {
    const col = Math.round((lon - minLon) / s);
    const row = Math.round((maxLat - lat) / s); // row 0 = north edge
    pixel[i] = row * cols + col;
  });

  // Pixel centres sit on lattice points, so the image extends half a cell beyond them.
  const h = s / 2;
  const corners: Corners = [
    [minLon - h, maxLat + h],
    [maxLon + h, maxLat + h],
    [maxLon + h, minLat - h],
    [minLon - h, minLat - h],
  ];
  return { cols, rows, pixel, corners };
}

/** RGBA pixels for one hour. Empty cells get the calm colour at zero alpha to avoid dark fringes. */
export function framePixels(heatmap: Heatmap, lattice: Lattice, hour: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(lattice.cols * lattice.rows * 4);
  const [r0, g0, b0] = HEAT_STOPS[0][1];
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r0;
    data[i + 1] = g0;
    data[i + 2] = b0;
  }
  heatmap.scores.forEach((row, i) => {
    const [r, g, b, a] = heatColor(row[hour]);
    const o = lattice.pixel[i] * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = Math.round(a * 255);
  });
  return data;
}

/** Closed ring of [lon, lat] points `radiusMi` from `center` (great-circle distance). */
export function circleRing(center: LonLat, radiusMi: number, steps = 128): LonLat[] {
  const [lon0, lat0] = center.map((d) => (d * Math.PI) / 180);
  const d = radiusMi / EARTH_RADIUS_MI;
  const ring: LonLat[] = [];
  for (let k = 0; k <= steps; k++) {
    const brg = (2 * Math.PI * k) / steps;
    const lat = Math.asin(Math.sin(lat0) * Math.cos(d) + Math.cos(lat0) * Math.sin(d) * Math.cos(brg));
    const lon =
      lon0 +
      Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(lat0), Math.cos(d) - Math.sin(lat0) * Math.sin(lat));
    ring.push([(lon * 180) / Math.PI, (lat * 180) / Math.PI]);
  }
  return ring;
}

/** Web Mercator y for a latitude; MapLibre stretches image sources linearly in this space. */
function mercatorY(latDeg: number): number {
  const lat = (latDeg * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + lat / 2));
}

/** Maps [lon, lat] to pixel coordinates on an image spanning `corners`. */
export function toImagePx(corners: Corners, width: number, height: number) {
  const [west, north] = corners[0];
  const [east, south] = corners[2];
  const yTop = mercatorY(north);
  const ySpan = yTop - mercatorY(south);
  return ([lon, lat]: LonLat): LonLat => [
    ((lon - west) / (east - west)) * width,
    ((yTop - mercatorY(lat)) / ySpan) * height,
  ];
}

/** Lazily renders and caches one data-URL image per hour. */
export class HeatmapFrames {
  readonly lattice: Lattice;
  readonly ring: LonLat[];
  private readonly cache = new Map<number, string>();
  private readonly small: HTMLCanvasElement;
  private readonly big: HTMLCanvasElement;
  private readonly heatmap: Heatmap;

  constructor(heatmap: Heatmap) {
    this.heatmap = heatmap;
    this.lattice = buildLattice(heatmap);
    this.ring = circleRing(heatmap.center as LonLat, heatmap.radius_mi);
    this.small = document.createElement("canvas");
    this.small.width = this.lattice.cols;
    this.small.height = this.lattice.rows;
    const scale = Math.max(1, Math.floor(FRAME_PX / Math.max(this.lattice.cols, this.lattice.rows)));
    this.big = document.createElement("canvas");
    this.big.width = this.lattice.cols * scale;
    this.big.height = this.lattice.rows * scale;
  }

  frame(hour: number): string {
    const h = Math.max(0, Math.min(this.heatmap.hours - 1, Math.round(hour)));
    let url = this.cache.get(h);
    if (!url) {
      const sctx = this.small.getContext("2d");
      const ctx = this.big.getContext("2d");
      if (!sctx || !ctx) throw new Error("Canvas 2D is not available");
      const { cols, rows, corners } = this.lattice;
      sctx.putImageData(new ImageData(framePixels(this.heatmap, this.lattice, h), cols, rows), 0, 0);

      const { width, height } = this.big;
      const px = toImagePx(corners, width, height);
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.beginPath();
      this.ring.forEach((p, i) => {
        const [x, y] = px(p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(this.small, 0, 0, width, height);
      ctx.restore();
      url = this.big.toDataURL("image/png");
      this.cache.set(h, url);
    }
    return url;
  }

  /** Render every frame during idle time so playback never stalls. */
  warmUp(): void {
    let h = 0;
    const step = (deadline?: IdleDeadline) => {
      while (h < this.heatmap.hours && (!deadline || deadline.timeRemaining() > 2)) {
        this.frame(h++);
      }
      if (h < this.heatmap.hours) schedule(step);
    };
    schedule(step);
  }
}

function schedule(fn: (deadline?: IdleDeadline) => void): void {
  if ("requestIdleCallback" in window) window.requestIdleCallback(fn);
  else setTimeout(() => fn(), 16);
}
