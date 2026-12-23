import { ApiError } from "../api/client";

/**
 * Plain-language messages for errors shown to drivers. Technical details
 * (status codes, service names, field names) stay in the console and server logs.
 */
export const FRIENDLY = {
  offline: "We couldn't connect. Check your internet connection and try again.",
  weatherLimit: "Weather forecasts are busy right now. Please try again in a little while.",
  servicesDown: "We couldn't get routes or weather right now. Please try again in a moment.",
  noRoute: "We couldn't find a road route between these places. Try different locations.",
  expired: "This trip has expired. Please plan it again.",
  tooFast: "You're planning trips quickly. Please wait a minute and try again.",
  invalid: "Some trip details need another look. Please check them and try again.",
  generic: "Something went wrong on our side. Please try again in a moment.",
} as const;

/** Validation messages the API writes for people; anything else from validation is replaced. */
const READABLE_VALIDATION = [
  /^Departure can't be in the past\.?$/,
  /^Departure must be within \d+ days/,
  /^Origin and destination are the same place\.?$/,
];

export function friendlyError(error: unknown): string {
  if (!(error instanceof ApiError)) return FRIENDLY.generic;
  switch (error.code) {
    case "network":
      return FRIENDLY.offline;
    case "provider_rate_limited":
      return FRIENDLY.weatherLimit;
    case "provider_unavailable":
      return FRIENDLY.servicesDown;
    case "trip_not_plannable":
      return FRIENDLY.noRoute;
    case "throttled":
      return FRIENDLY.tooFast;
    case "invalid":
      return READABLE_VALIDATION.some((re) => re.test(error.message))
        ? error.message.replace(/;.*$/, ".")
        : FRIENDLY.invalid;
  }
  if (error.status === 404) return FRIENDLY.expired;
  if (error.status === 429) return FRIENDLY.tooFast;
  return FRIENDLY.generic;
}
