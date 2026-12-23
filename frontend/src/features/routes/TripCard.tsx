import { useEffect, useRef } from "react";

import type { Checkpoint, Plan, Route } from "../../shared/api/types";
import { formatLb, formatTime } from "../../shared/lib/format";
import { RISK_COLOR, RISK_LABEL } from "../../shared/lib/risk";
import { usePlanUi } from "../trip-plan/store";

interface TripCardProps {
  plan: Plan;
  route: Route;
}

/**
 * The planned trip in the same from / to card as the form, so the layout does not
 * jump after planning. The selected route's weather checks sit between origin and
 * destination in a short scrolling list; tapping one shows it on the map.
 */
export function TripCard({ plan, route }: TripCardProps) {
  const focused = usePlanUi((s) => s.focusedCheckpoint);
  const focus = usePlanUi((s) => s.focusCheckpoint);
  const list = useRef<HTMLOListElement>(null);
  const cps = route.checkpoints;
  const first = cps[0];
  const last = cps[cps.length - 1];
  const middle = cps.slice(1, -1);

  // Keep a checkpoint picked on the map visible in the list.
  useEffect(() => {
    list.current?.querySelector('[aria-current="location"]')?.scrollIntoView({ block: "nearest" });
  }, [focused]);

  const row = (cp: Checkpoint, kind: RowKind, title: string) => (
    <CheckRow
      cp={cp}
      kind={kind}
      title={title}
      active={focused?.routeId === route.id && focused.index === cp.index}
      onSelect={() => focus({ routeId: route.id, index: cp.index })}
    />
  );

  return (
    <section aria-label={`${route.label} trip`} className="rounded-2xl bg-slate-100 py-1">
      <ol>
        {first && <li>{row(first, "origin", plan.origin.label)}</li>}
        {middle.length > 0 && (
          <li>
            <ol
              ref={list}
              aria-label={`${middle.length} weather checks on ${route.label}, every ${plan.interval_mi} mi`}
              className="max-h-72 overflow-y-auto overscroll-contain"
            >
              {middle.map((cp) => (
                <li key={cp.index}>{row(cp, "check", `Mile ${cp.distance_mi.toFixed(0)}`)}</li>
              ))}
            </ol>
          </li>
        )}
        {last && last !== first && <li>{row(last, "destination", plan.destination.label)}</li>}
      </ol>
      <p className="px-3 pt-0.5 pb-2 pl-11 text-xs text-slate-500">
        {formatLb(plan.load_lb)} · {middle.length} weather checks every {plan.interval_mi} mi · forecast for
        when the truck reaches each point
      </p>
    </section>
  );
}

type RowKind = "origin" | "check" | "destination";

interface CheckRowProps {
  cp: Checkpoint;
  kind: RowKind;
  title: string;
  active: boolean;
  onSelect: () => void;
}

function CheckRow({ cp, kind, title, active, onSelect }: CheckRowProps) {
  const w = cp.weather;
  const conditions = w
    ? `wind ${w.wind_mph.toFixed(0)} mph · rain ${w.rain_in_hr.toFixed(2)} · snow ${w.snow_in_hr.toFixed(2)} in/hr`
    : "no forecast this far ahead";
  const when = kind === "origin" ? "Leaves " : kind === "destination" ? "Arrives " : "";
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "location" : undefined}
      className={`grid w-full grid-cols-[1.25rem_1fr] gap-x-3 px-3 text-left transition ${
        active ? "bg-white" : "hover:bg-slate-200/60"
      }`}
    >
      <Rail kind={kind} color={RISK_COLOR[cp.risk]} />
      <span className="min-w-0 py-2">
        <span className="flex items-baseline justify-between gap-2">
          <span className={`truncate text-sm text-ink ${kind === "check" ? "font-medium" : "font-semibold"}`}>
            {title}
          </span>
          <RiskText risk={cp.risk} />
        </span>
        <span className="block text-xs text-slate-600 tabular-nums">
          {when}
          {formatTime(cp.eta)} · {conditions}
        </span>
        {cp.reasons.length > 0 && cp.risk !== "low" && (
          <span className="block text-xs text-slate-700">{cp.reasons[0]}</span>
        )}
      </span>
    </button>
  );
}

function RiskText({ risk }: { risk: Checkpoint["risk"] }) {
  return (
    <span className="shrink-0 text-xs font-medium" style={{ color: risk === "low" ? "#1f7a53" : undefined }}>
      {RISK_LABEL[risk]}
    </span>
  );
}

/** The vertical rail with the same shapes as the form and the map: ring, dot, square. */
function Rail({ kind, color }: { kind: RowKind; color?: string }) {
  return (
    <span aria-hidden="true" className="relative flex justify-center">
      <span
        className={`absolute w-px bg-slate-400 ${kind === "origin" ? "top-1/2" : "top-0"} ${
          kind === "destination" ? "bottom-1/2" : "bottom-0"
        }`}
      />
      {color && kind === "check" && (
        <span
          className="relative mt-[13px] h-2.5 w-2.5 rounded-full ring-2 ring-slate-100"
          style={{ background: color }}
        />
      )}
      {color && kind !== "check" && (
        <span
          className={`relative mt-[12px] h-3 w-3 border-[2.5px] border-ink ring-2 ring-slate-100 ${
            kind === "origin" ? "rounded-full bg-white" : "rounded-[2px] bg-ink"
          }`}
        />
      )}
    </span>
  );
}
