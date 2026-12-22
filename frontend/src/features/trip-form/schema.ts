import { z } from "zod";

import type { PlanTripInput } from "../../shared/api/types";

const place = z.object(
  { label: z.string(), lat: z.number(), lon: z.number() },
  { required_error: "Pick a place from the list", invalid_type_error: "Pick a place from the list" },
);

const MAX_DAYS_AHEAD = 14;

/** Mirrors the backend rules so most mistakes are caught before a request. */
export const tripFormSchema = z
  .object({
    origin: place,
    destination: place,
    departure: z
      .string()
      .min(1, "Choose a departure time")
      .refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid date")
      .refine((v) => new Date(v).getTime() > Date.now() - 60 * 60 * 1000, "Departure can't be in the past")
      .refine(
        (v) => new Date(v).getTime() < Date.now() + MAX_DAYS_AHEAD * 86_400_000,
        `Forecasts only reach ${MAX_DAYS_AHEAD} days ahead`,
      ),
    loadLb: z.coerce
      .number({ invalid_type_error: "Enter the load weight" })
      .min(0, "Weight can't be negative")
      .max(150_000, "Maximum is 150,000 lb"),
    interval: z.union([z.literal(10), z.literal(25), z.literal(50)]),
  })
  .refine((v) => !(v.origin.lat === v.destination.lat && v.origin.lon === v.destination.lon), {
    message: "Origin and destination must differ",
    path: ["destination"],
  });

export type TripFormValues = z.infer<typeof tripFormSchema>;

export function toPlanInput(v: TripFormValues): PlanTripInput {
  return {
    origin: v.origin,
    destination: v.destination,
    // datetime-local is local time without zone; Date() reads it as local, ISO adds the offset.
    departure_at: new Date(v.departure).toISOString(),
    load_lb: v.loadLb,
    interval_mi: v.interval,
  };
}
