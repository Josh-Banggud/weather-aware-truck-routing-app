import { describe, expect, it } from "vitest";

import { ApiError } from "../api/client";
import { FRIENDLY, friendlyError } from "./errors";

const api = (status: number, message: string, code?: string) => new ApiError(status, message, code);

describe("friendlyError", () => {
  it("never shows service names or status codes", () => {
    const technical = [
      api(503, "The open-meteo service's free usage limit has been reached.", "provider_rate_limited"),
      api(502, "The tomtom service is unavailable right now.", "provider_unavailable"),
      api(500, "Request failed (500)."),
      api(200, "The server sent an unexpected response.", "bad_response"),
      new TypeError("Cannot read properties of null"),
    ];
    for (const e of technical) {
      const msg = friendlyError(e);
      expect(msg).not.toMatch(/open-meteo|tomtom|\d{3}|null|server sent/i);
    }
  });

  it("maps known failures to specific advice", () => {
    expect(friendlyError(api(0, "x", "network"))).toBe(FRIENDLY.offline);
    expect(friendlyError(api(503, "x", "provider_rate_limited"))).toBe(FRIENDLY.weatherLimit);
    expect(friendlyError(api(422, "x", "trip_not_plannable"))).toBe(FRIENDLY.noRoute);
    expect(friendlyError(api(429, "x", "throttled"))).toBe(FRIENDLY.tooFast);
    expect(friendlyError(api(404, "x", "not_found"))).toBe(FRIENDLY.expired);
  });

  it("keeps the API's readable validation messages and hides framework ones", () => {
    expect(friendlyError(api(400, "Departure can't be in the past.", "invalid"))).toBe(
      "Departure can't be in the past.",
    );
    expect(
      friendlyError(api(400, "Departure must be within 14 days; forecasts don't reach further.", "invalid")),
    ).toBe("Departure must be within 14 days.");
    expect(friendlyError(api(400, "Ensure this value is less than or equal to 90.", "invalid"))).toBe(
      FRIENDLY.invalid,
    );
  });
});
