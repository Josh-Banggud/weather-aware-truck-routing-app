import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";

import { apiFetch } from "../../shared/api/client";
import type { Heatmap, Place, Plan, PlanTripInput } from "../../shared/api/types";

export function usePlanTrip() {
  return useMutation({
    mutationKey: ["plan-trip"],
    mutationFn: (input: PlanTripInput) =>
      apiFetch<Plan>("/trips/plan/", { method: "POST", body: JSON.stringify(input) }),
  });
}

export function useHeatmap(planId: string | undefined) {
  return useQuery({
    queryKey: ["heatmap", planId],
    queryFn: () => apiFetch<Heatmap>(`/trips/${planId}/heatmap/`),
    enabled: Boolean(planId),
    staleTime: Infinity,
    retry: 1,
  });
}

export function usePlaceSearch(query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ["geocode", q.toLowerCase()],
    queryFn: ({ signal }) =>
      apiFetch<Place[]>(`/geocode/?q=${encodeURIComponent(q)}`, { signal }),
    enabled: q.length >= 2,
    staleTime: 60 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}
