import type { Checkpoint, Plan, Route } from "../../shared/api/types";
import { formatTime } from "../../shared/lib/format";
import { RISK_COLOR, RISK_LABEL } from "../../shared/lib/risk";
import { usePlanUi } from "../trip-plan/store";

/** Checkpoints of the selected route as a delivery-style timeline; tap one to see it on the map. */
export function TripTimeline({ plan, route }: { plan: Plan; route: Route }) {
  const focused = usePlanUi((s) => s.focusedCheckpoint);
  const focus = usePlanUi((s) => s.focusCheckpoint);
  const last = route.checkpoints.length - 1;

  return (
    <section aria-labelledby="timeline-heading">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 id="timeline-heading" className="text-base font-semibold text-ink">
          {route.label} timeline
        </h2>
        <span className="text-xs text-slate-500">{route.checkpoints.length} weather checks</span>
      </div>
      <ol className="rounded-2xl bg-white ring-1 ring-slate-200">
        {route.checkpoints.map((cp, i) => (
          <li key={cp.index}>
            <TimelineRow
              cp={cp}
              title={
                i === 0
                  ? `Depart · ${plan.origin.label}`
                  : i === last
                    ? `Arrive · ${plan.destination.label}`
                    : `Mile ${cp.distance_mi.toFixed(0)}`
              }
              first={i === 0}
              last={i === last}
              active={focused?.routeId === route.id && focused.index === cp.index}
              onSelect={() => focus({ routeId: route.id, index: cp.index })}
            />
          </li>
        ))}
      </ol>
      <p className="mt-1.5 text-xs text-slate-500">Weather is the forecast for when the truck reaches each point.</p>
    </section>
  );
}

interface TimelineRowProps {
  cp: Checkpoint;
  title: string;
  first: boolean;
  last: boolean;
  active: boolean;
  onSelect: () => void;
}

function TimelineRow({ cp, title, first, last, active, onSelect }: TimelineRowProps) {
  const w = cp.weather;
  const conditions = w
    ? `Wind ${w.wind_mph.toFixed(0)} mph · rain ${w.rain_in_hr.toFixed(2)} · snow ${w.snow_in_hr.toFixed(2)} in/hr`
    : "No forecast this far ahead";
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "location" : undefined}
      className={`grid w-full grid-cols-[4.5rem_1rem_1fr] gap-x-3 px-3 text-left transition first:rounded-t-2xl last:rounded-b-2xl ${
        active ? "bg-slate-100" : "hover:bg-slate-50"
      }`}
    >
      <span className="py-3 text-xs leading-5 text-slate-600 tabular-nums">{formatTime(cp.eta)}</span>
      <span aria-hidden="true" className="relative flex justify-center">
        <span className={`absolute w-px bg-slate-300 ${first ? "top-1/2" : "top-0"} ${last ? "bottom-1/2" : "bottom-0"}`} />
        <span
          className="relative mt-[15px] h-3 w-3 rounded-full ring-2 ring-white"
          style={{ background: RISK_COLOR[cp.risk] }}
        />
      </span>
      <span className="min-w-0 py-2.5">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-medium text-ink">{title}</span>
          <span className="shrink-0 text-xs font-medium" style={{ color: cp.risk === "low" ? "#1f7a53" : undefined }}>
            {RISK_LABEL[cp.risk]}
          </span>
        </span>
        <span className="block text-xs text-slate-500 tabular-nums">{conditions}</span>
        {cp.reasons.length > 0 && cp.risk !== "low" && (
          <span className="block text-xs text-slate-700">{cp.reasons[0]}</span>
        )}
      </span>
    </button>
  );
}
