/**
 * Friendly aliases over the types generated from the backend's OpenAPI schema
 * (`npm run gen:api` regenerates schema.d.ts). Never edit schema.d.ts by hand.
 */
import type { components } from "./schema";

type Schemas = components["schemas"];

export type Place = Schemas["Place"];
export type PlanTripInput = Schemas["PlanTripRequest"];
export type Plan = Schemas["PlanResponse"];
export type Route = Schemas["Route"];
export type Checkpoint = Schemas["Checkpoint"];
export type Recommendation = Schemas["Recommendation"];
export type Heatmap = Schemas["HeatmapResponse"];
export type RiskKey = Schemas["CheckpointRiskEnum"];
export type IntervalMi = Schemas["IntervalMiEnum"];
