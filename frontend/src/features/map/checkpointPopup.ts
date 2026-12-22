import type { Checkpoint } from "../../shared/api/types";
import { formatTime } from "../../shared/lib/format";
import { RISK_COLOR, RISK_LABEL } from "../../shared/lib/risk";

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** HTML for the MapLibre popup (outside React, so content is escaped by hand). */
export function checkpointPopupHtml(routeLabel: string, cp: Checkpoint): string {
  const w = cp.weather;
  const rows = w
    ? `<dl class="cp-grid">
        <dt>Wind</dt><dd>${w.wind_mph.toFixed(0)} mph <span class="muted">(gusts ${w.gust_mph.toFixed(0)})</span></dd>
        <dt>Rain</dt><dd>${w.rain_in_hr.toFixed(2)} in/hr</dd>
        <dt>Snow</dt><dd>${w.snow_in_hr.toFixed(2)} in/hr</dd>
      </dl>`
    : `<p class="muted">No forecast available this far ahead.</p>`;
  const reasons = cp.reasons.length
    ? `<ul class="cp-reasons">${cp.reasons.map((r) => `<li>${escape(r)}</li>`).join("")}</ul>`
    : "";
  return `
    <div class="cp-popup">
      <div class="cp-head">
        <span class="cp-chip" style="background:${RISK_COLOR[cp.risk]}">${RISK_LABEL[cp.risk]}</span>
        <span class="muted">${escape(routeLabel)} · mile ${cp.distance_mi.toFixed(0)}</span>
      </div>
      <p class="cp-eta">ETA <strong>${escape(formatTime(cp.eta))}</strong></p>
      ${rows}
      ${reasons}
    </div>`;
}
