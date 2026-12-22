import type { RiskKey } from "../api/types";

/** Ordered from least to most severe; "unknown" = beyond the forecast. */
export const RISK_LEVELS = ["low", "moderate", "high", "severe", "no_travel"] as const;

export const RISK_LABEL: Record<RiskKey, string> = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
  severe: "Severe",
  no_travel: "No Travel",
  unknown: "No forecast",
};

/**
 * Colour-blind-friendly sequential ramp (yellow → orange → red → purple),
 * always paired with a text label so colour is never the only signal.
 */
export const RISK_COLOR: Record<RiskKey, string> = {
  low: "#2f9e6e",
  moderate: "#e9b116",
  high: "#f0782a",
  severe: "#d7263d",
  no_travel: "#6b1f7a",
  unknown: "#9aa3ad",
};

/** Heatmap colours by severity score (0–40 = level × 10), with opacity. */
export const HEAT_STOPS: Array<[score: number, rgba: [number, number, number, number]]> = [
  [0, [47, 158, 110, 0]],
  [6, [47, 158, 110, 0.18]],
  [10, [233, 177, 22, 0.45]],
  [20, [240, 120, 42, 0.6]],
  [30, [215, 38, 61, 0.7]],
  [40, [107, 31, 122, 0.8]],
];

export function heatColor(score: number): [number, number, number, number] {
  if (score < 0) return [0, 0, 0, 0];
  for (let i = 1; i < HEAT_STOPS.length; i++) {
    const [s1, c1] = HEAT_STOPS[i];
    if (score <= s1) {
      const [s0, c0] = HEAT_STOPS[i - 1];
      const t = (score - s0) / (s1 - s0);
      return [0, 1, 2, 3].map((k) => c0[k] + (c1[k] - c0[k]) * t) as [number, number, number, number];
    }
  }
  return HEAT_STOPS[HEAT_STOPS.length - 1][1];
}
