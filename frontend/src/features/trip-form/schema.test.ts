import { describe, expect, it } from "vitest";

import { toDateTimeLocal } from "../../shared/lib/format";
import { toPlanInput, tripFormSchema } from "./schema";

const denver = { label: "Denver, CO", lat: 39.74, lon: -104.99 };
const slc = { label: "Salt Lake City, UT", lat: 40.76, lon: -111.89 };
const inHours = (h: number) => toDateTimeLocal(new Date(Date.now() + h * 3_600_000));

const valid = { origin: denver, destination: slc, departure: inHours(2), loadLb: 42000, interval: 25 };

describe("tripFormSchema", () => {
  it("accepts a valid trip", () => {
    expect(tripFormSchema.safeParse(valid).success).toBe(true);
  });

  it("requires picking places from the list", () => {
    const r = tripFormSchema.safeParse({ ...valid, origin: undefined });
    expect(r.success).toBe(false);
  });

  it("rejects past departures and ones beyond the forecast", () => {
    expect(tripFormSchema.safeParse({ ...valid, departure: inHours(-3) }).success).toBe(false);
    expect(tripFormSchema.safeParse({ ...valid, departure: inHours(24 * 15) }).success).toBe(false);
  });

  it("rejects identical origin and destination", () => {
    const r = tripFormSchema.safeParse({ ...valid, destination: denver });
    expect(r.success).toBe(false);
  });

  it("converts local departure time to an ISO instant", () => {
    const parsed = tripFormSchema.parse(valid);
    const input = toPlanInput(parsed);
    expect(new Date(input.departure_at).getTime()).toBe(new Date(valid.departure).getTime());
    expect(input.interval_mi).toBe(25);
  });
});
