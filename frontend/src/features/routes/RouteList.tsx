import type { Plan, Route } from "../../shared/api/types";
import { formatDuration, formatMiles, formatTime } from "../../shared/lib/format";
import { RISK_COLOR, RISK_LABEL, RISK_LEVELS } from "../../shared/lib/risk";
import { RiskChip } from "../../shared/ui/RiskChip";
import { usePlanUi } from "../trip-plan/store";

export function RecommendationBanner({ plan }: { plan: Plan }) {
  const rec = plan.recommendation;
  const route = plan.routes.find((r) => r.id === rec.route_id);
  const blocked = rec.all_routes_blocked;
  return (
    <section
      aria-live="polite"
      className={`rounded-xl p-3 ring-1 ${
        blocked ? "bg-purple-50 ring-purple-200" : "bg-emerald-50 ring-emerald-200"
      }`}
    >
      <p className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
        {blocked ? "No safe route right now" : "Recommended"}
      </p>
      <p className="mt-0.5 text-base font-semibold text-slate-900">
        {route?.label} · {route && formatDuration(route.duration_s)}
      </p>
      <p className="mt-1 text-sm text-slate-700">{rec.summary}</p>
    </section>
  );
}

export function RouteList({ plan }: { plan: Plan }) {
  const selectedRouteId = usePlanUi((s) => s.selectedRouteId);
  const selectRoute = usePlanUi((s) => s.selectRoute);
  const ranked = plan.recommendation.ranking
    .map((id) => plan.routes.find((r) => r.id === id))
    .filter((r): r is Route => Boolean(r));

  return (
    <ul className="space-y-2" aria-label="Route options">
      {ranked.map((route) => (
        <li key={route.id}>
          <RouteCard
            route={route}
            recommended={route.id === plan.recommendation.route_id}
            comparison={plan.recommendation.comparisons[route.id]}
            selected={route.id === selectedRouteId}
            onSelect={() => selectRoute(route.id)}
          />
        </li>
      ))}
    </ul>
  );
}

interface RouteCardProps {
  route: Route;
  recommended: boolean;
  comparison: string | undefined;
  selected: boolean;
  onSelect: () => void;
}

function RouteCard({ route, recommended, comparison, selected, onSelect }: RouteCardProps) {
  const s = route.summary;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`w-full rounded-xl p-3 text-left ring-1 transition ${
        selected ? "bg-blue-50 ring-2 ring-blue-600" : "bg-white ring-slate-200 hover:ring-slate-400"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-900">{route.label}</span>
          {recommended && (
            <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
              Best
            </span>
          )}
          {route.source === "detour" && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
              Alternate corridor
            </span>
          )}
        </div>
        <RiskChip risk={s.max_risk} size="xs" />
      </div>

      <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
        <Stat label="Drive time" value={formatDuration(route.duration_s)} />
        <Stat label="Distance" value={formatMiles(route.distance_mi)} />
        <Stat label="Arrive" value={formatTime(route.arrival)} />
      </dl>

      <RiskBar route={route} />

      <p className="mt-2 text-xs text-slate-600">
        Severe {s.miles_by_level.severe.toFixed(0)} mi · High {s.miles_by_level.high.toFixed(0)} mi ·
        Avg risk {s.avg_risk.toFixed(2)}
        {s.miles_by_level.no_travel > 0 && (
          <strong className="text-purple-800"> · No Travel {s.miles_by_level.no_travel.toFixed(0)} mi</strong>
        )}
      </p>
      {comparison && !recommended && (
        <p className="mt-1 text-xs text-slate-500">Best route wins: {comparison}.</p>
      )}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-900">{value}</dd>
    </div>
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
    <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`Risk by distance: ${description}`}>
      {parts.map((p) => (
        <span key={p.key} style={{ width: `${(p.mi / total) * 100}%`, background: RISK_COLOR[p.key] }} />
      ))}
    </div>
  );
}
