import type { Plan, Route } from "../../shared/api/types";
import { formatDuration, formatMiles, formatTime } from "../../shared/lib/format";
import { RISK_COLOR, RISK_LABEL, RISK_LEVELS } from "../../shared/lib/risk";
import { usePlanUi } from "../trip-plan/store";

/** Route choices, best first, styled like ride options in a hailing app. */
export function RouteOptions({ plan }: { plan: Plan }) {
  const selectedRouteId = usePlanUi((s) => s.selectedRouteId);
  const selectRoute = usePlanUi((s) => s.selectRoute);
  const rec = plan.recommendation;
  const best = plan.routes.find((r) => r.id === rec.route_id);
  const ranked = rec.ranking
    .map((id) => plan.routes.find((r) => r.id === id))
    .filter((r): r is Route => Boolean(r));

  return (
    <section aria-labelledby="routes-heading" className="space-y-2">
      <h2 id="routes-heading" className="text-base font-semibold text-ink">
        Choose a route
      </h2>
      {rec.all_routes_blocked && (
        <p role="alert" className="rounded-xl bg-purple-50 p-3 text-sm text-purple-900">
          {rec.summary}
        </p>
      )}
      <ul className="space-y-2">
        {ranked.map((route) => {
          const isBest = route.id === rec.route_id;
          const reason = isBest
            ? rec.all_routes_blocked
              ? "Least risky option"
              : rec.summary
            : rec.comparisons[route.id] && best
              ? `${best.label} is better: ${rec.comparisons[route.id]}.`
              : undefined;
          return (
            <li key={route.id}>
              <RouteRow
                route={route}
                best={isBest && !rec.all_routes_blocked}
                reason={reason}
                selected={route.id === selectedRouteId}
                onSelect={() => selectRoute(route.id)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface RouteRowProps {
  route: Route;
  best: boolean;
  reason: string | undefined;
  selected: boolean;
  onSelect: () => void;
}

function RouteRow({ route, best, reason, selected, onSelect }: RouteRowProps) {
  const s = route.summary;
  const letter = route.label.slice(-1);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex w-full gap-3 rounded-2xl p-3 text-left transition ${
        selected ? "bg-white ring-2 ring-ink" : "bg-white ring-1 ring-slate-200 hover:ring-slate-400"
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold ${
          selected ? "bg-ink text-white" : "bg-slate-100 text-ink"
        }`}
      >
        {letter}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-lg leading-tight font-semibold text-ink tabular-nums">
            {formatDuration(route.duration_s)}
          </span>
          <RiskLabel risk={s.max_risk} />
        </span>
        <span className="mt-0.5 block text-sm text-slate-600">
          <span className="sr-only">{route.label}. </span>
          Arrive {formatTime(route.arrival)} · {formatMiles(route.distance_mi)}
          {route.source === "detour" && " · alternate corridor"}
        </span>
        <RiskBar route={route} />
        <span className="mt-1.5 block text-xs text-slate-600 tabular-nums">
          {s.miles_by_level.no_travel > 0 && (
            <strong className="font-semibold text-purple-800">
              {s.miles_by_level.no_travel.toFixed(0)} mi No Travel ·{" "}
            </strong>
          )}
          {s.miles_by_level.severe.toFixed(0)} mi Severe · {s.miles_by_level.high.toFixed(0)} mi High
        </span>
        {reason && (
          <span className={`mt-1 block text-xs leading-snug ${best ? "font-medium text-emerald-700" : "text-slate-500"}`}>
            {best ? `Recommended. ${reason}` : reason}
          </span>
        )}
      </span>
    </button>
  );
}

function RiskLabel({ risk }: { risk: Route["summary"]["max_risk"] }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-700">
      <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: RISK_COLOR[risk] }} />
      <span>
        <span className="sr-only">Worst conditions: </span>
        {RISK_LABEL[risk]}
      </span>
    </span>
  );
}

/** Share of the route's miles at each risk level. */
function RiskBar({ route }: { route: Route }) {
  const miles = route.summary.miles_by_level;
  const total = route.distance_mi || 1;
  const parts = [
    ...RISK_LEVELS.map((k) => ({ key: k, mi: miles[k] })),
    { key: "unknown" as const, mi: route.summary.unknown_mi },
  ].filter((p) => p.mi > 0);
  const description = parts.map((p) => `${RISK_LABEL[p.key]} ${p.mi.toFixed(0)} mi`).join(", ");
  return (
    <span
      className="mt-2 flex h-1.5 gap-px overflow-hidden rounded-full bg-slate-100"
      role="img"
      aria-label={`Miles by risk: ${description}`}
    >
      {parts.map((p) => (
        <span key={p.key} style={{ width: `${(p.mi / total) * 100}%`, background: RISK_COLOR[p.key] }} />
      ))}
    </span>
  );
}
