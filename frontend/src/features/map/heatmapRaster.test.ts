import { describe, expect, it } from "vitest";

import type { Heatmap } from "../../shared/api/types";
import { buildLattice, framePixels } from "./heatmapRaster";

const HEATMAP: Heatmap = {
  plan_id: "p",
  start: "2026-12-23T08:00:00Z",
  hours: 2,
  spacing_deg: 0.5,
  // An L-shaped corridor: three points on a 2×2 lattice, one cell empty.
  points: [
    [-105, 40],
    [-104.5, 40],
    [-105, 40.5],
  ],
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
