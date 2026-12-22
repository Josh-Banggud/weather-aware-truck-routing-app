/**
 * Renders the corridor heatmap as a small raster image, one pixel per grid point.
 *
 * The backend's grid points sit on a regular lat/lon lattice, so each frame fits
 * in a tiny image (typically under 80×80 px). MapLibre draws it as an image
 * source with linear resampling, so the GPU smooths it into a continuous field.
 * Each hour's frame is rendered once and cached; moving the slider only swaps
 * the image, which keeps scrubbing smooth.
 */
import type { Heatmap } from "../../shared/api/types";
import { HEAT_STOPS, heatColor } from "../../shared/lib/risk";

export type Corners = [[number, number], [number, number], [number, number], [number, number]];

export interface Lattice {
  cols: number;
  rows: number;
  /** Pixel index (row * cols + col) for each heatmap point, same order as `points`. */
  pixel: Int32Array;
  /** Image corners: top-left, top-right, bottom-right, bottom-left as [lon, lat]. */
  corners: Corners;
}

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

/** Lazily renders and caches one data-URL image per hour. */
export class HeatmapFrames {
  readonly lattice: Lattice;
  private readonly cache = new Map<number, string>();
  private readonly canvas: HTMLCanvasElement;
  private readonly heatmap: Heatmap;

  constructor(heatmap: Heatmap) {
    this.heatmap = heatmap;
    this.lattice = buildLattice(heatmap);
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.lattice.cols;
    this.canvas.height = this.lattice.rows;
  }

  frame(hour: number): string {
    const h = Math.max(0, Math.min(this.heatmap.hours - 1, Math.round(hour)));
    let url = this.cache.get(h);
    if (!url) {
      const ctx = this.canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas 2D is not available");
      const pixels = framePixels(this.heatmap, this.lattice, h);
      ctx.putImageData(new ImageData(pixels, this.lattice.cols, this.lattice.rows), 0, 0);
      url = this.canvas.toDataURL("image/png");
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
