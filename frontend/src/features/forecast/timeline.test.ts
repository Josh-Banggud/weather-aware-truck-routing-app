import { describe, expect, it } from "vitest";

import { elapsedAtHour, milesAt, positionAt } from "./timeline";

const GEOM = [
  [-105, 40],
  [-105, 41],
  [-104, 41],
];
const ELAPSED = [0, 3600, 5400];

describe("positionAt", () => {
  it("is at the origin before departure", () => {
    const p = positionAt(GEOM, ELAPSED, -10);
    expect(p.lngLat).toEqual([-105, 40]);
    expect(p.status).toBe("not_departed");
  });

  it("interpolates within a segment by elapsed time", () => {
    const p = positionAt(GEOM, ELAPSED, 1800);
    expect(p.status).toBe("en_route");
    expect(p.lngLat[1]).toBeCloseTo(40.5);
    expect(positionAt(GEOM, ELAPSED, 4500).lngLat[0]).toBeCloseTo(-104.5);
  });

  it("reports the heading of travel", () => {
    expect(positionAt(GEOM, ELAPSED, 1800).bearing).toBeCloseTo(0); // heading north
    expect(positionAt(GEOM, ELAPSED, 4500).bearing).toBeCloseTo(90, 0); // heading east
  });

  it("is at the destination after arrival", () => {
    const p = positionAt(GEOM, ELAPSED, 9999);
    expect(p.lngLat).toEqual([-104, 41]);
    expect(p.status).toBe("arrived");
  });
});

describe("milesAt", () => {
  const cps = [
    { elapsed_s: 0, distance_mi: 0 },
    { elapsed_s: 3600, distance_mi: 50 },
    { elapsed_s: 5400, distance_mi: 80 },
  ];
  it("interpolates distance between checkpoints and clamps at the ends", () => {
    expect(milesAt(cps, -5)).toBe(0);
    expect(milesAt(cps, 1800)).toBe(25);
    expect(milesAt(cps, 4500)).toBe(65);
    expect(milesAt(cps, 9999)).toBe(80);
  });
});

describe("elapsedAtHour", () => {
  it("measures from the actual departure, not the rounded heatmap start", () => {
    // Departure 08:20, heatmap starts 08:00: slider hour 1 = 09:00 = 40 min after departure.
    expect(elapsedAtHour("2026-12-23T08:00:00Z", "2026-12-23T08:20:00Z", 1)).toBe(2400);
    expect(elapsedAtHour("2026-12-23T08:00:00Z", "2026-12-23T08:20:00Z", 0)).toBe(-1200);
  });
});
