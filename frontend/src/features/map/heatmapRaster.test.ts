import { describe, expect, it } from "vitest";

import type { Heatmap } from "../../shared/api/types";
import { buildLattice, circleRing, framePixels, toImagePx } from "./heatmapRaster";

const HEATMAP: Heatmap = {
  plan_id: "p",
  start: "2026-12-23T08:00:00Z",
  hours: 2,
  spacing_deg: 0.5,
  // Three points on a 2×2 lattice, one cell empty.
  points: [
    [-105, 40],
    [-104.5, 40],
    [-105, 40.5],
  ],
  center: [-104.75, 40.25],
  radius_mi: 30,
  scores: [
    [0, 40],
    [20, 20],
    [-1, 10],
  ],
};

describe("buildLattice", () => {
  it("maps points onto pixels with row 0 at the north edge", () => {
    const l = buildLattice(HEATMAP);
    expect([l.cols, l.rows]).toEqual([2, 2]);
    expect(Array.from(l.pixel)).toEqual([2, 3, 0]);
  });

  it("extends the image half a cell beyond the outer points", () => {
    expect(buildLattice(HEATMAP).corners).toEqual([
      [-105.25, 40.75],
      [-104.25, 40.75],
      [-104.25, 39.75],
      [-105.25, 39.75],
    ]);
  });
});

describe("framePixels", () => {
  it("colours by score and leaves empty or no-data cells transparent", () => {
    const l = buildLattice(HEATMAP);
    const hour1 = framePixels(HEATMAP, l, 1);
    const alpha = (px: number) => hour1[px * 4 + 3];
    expect(alpha(2)).toBeGreaterThan(alpha(3)); // No Travel (40) more opaque than High (20)
    expect(alpha(1)).toBe(0); // empty lattice cell
    const hour0 = framePixels(HEATMAP, l, 0);
    expect(hour0[0 * 4 + 3]).toBe(0); // score −1 = no data
    expect(hour0[2 * 4 + 3]).toBe(0); // score 0 = calm, fully transparent
  });
});

describe("circle clip", () => {
  it("builds a closed ring at the given distance", () => {
    const ring = circleRing([-105, 40], 69.09, 4); // ~1° of latitude
    expect(ring).toHaveLength(5);
    expect(ring[0][1]).toBeCloseTo(41, 1); // due north
    expect(ring[2][1]).toBeCloseTo(39, 1); // due south
    expect(ring[4]).toEqual(ring[0]);
  });

  it("maps the image corners to the canvas corners", () => {
    const corners = buildLattice(HEATMAP).corners;
    const px = toImagePx(corners, 200, 100);
    const [x0, y0] = px(corners[0]);
    const [x1, y1] = px(corners[2]);
    expect(x0).toBeCloseTo(0);
    expect(y0).toBeCloseTo(0);
    expect(x1).toBeCloseTo(200);
    expect(y1).toBeCloseTo(100);
  });
});
