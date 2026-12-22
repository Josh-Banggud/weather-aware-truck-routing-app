import type { RiskKey } from "../api/types";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";

export function RiskChip({ risk, size = "sm" }: { risk: RiskKey; size?: "sm" | "xs" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-medium text-white ${
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-1.5 py-px text-[11px]"
      }`}
      style={{ background: RISK_COLOR[risk] }}
    >
      {RISK_LABEL[risk]}
    </span>
  );
}
