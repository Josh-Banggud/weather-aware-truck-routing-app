import { describe, expect, it } from "vitest";

import { elapsedAtHour, positionAt } from "./timeline";

const GEOM = [
  [-105, 40],
  [-105, 41],
  [-104, 41],
];
const ELAPSED = [0, 3600, 5400];

describe("positionAt", () => {
  it("is at the origin before departure", () => {
    expect(positionAt(GEOM, ELAPSED, -10)).toEqual({ lngLat: [-105, 40], status: "not_departed" });
  });

  it("interpolates within a segment by elapsed time", () => {
    const p = positionAt(GEOM, ELAPSED, 1800);
    expect(p.status).toBe("en_route");
    expect(p.lngLat[1]).toBeCloseTo(40.5);
    expect(positionAt(GEOM, ELAPSED, 4500).lngLat[0]).toBeCloseTo(-104.5);
  });

  it("is at the destination after arrival", () => {
    expect(positionAt(GEOM, ELAPSED, 9999)).toEqual({ lngLat: [-104, 41], status: "arrived" });
  });
});

describe("elapsedAtHour", () => {
  it("measures from the actual departure, not the rounded heatmap start", () => {
    // Departure 08:20, heatmap starts 08:00: slider hour 1 = 09:00 = 40 min after departure.
    expect(elapsedAtHour("2026-12-23T08:00:00Z", "2026-12-23T08:20:00Z", 1)).toBe(2400);
    expect(elapsedAtHour("2026-12-23T08:00:00Z", "2026-12-23T08:20:00Z", 0)).toBe(-1200);
  });
});
