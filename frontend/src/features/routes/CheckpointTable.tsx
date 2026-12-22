import type { Route } from "../../shared/api/types";
import { formatTime } from "../../shared/lib/format";
import { RiskChip } from "../../shared/ui/RiskChip";
import { usePlanUi } from "../trip-plan/store";

export function CheckpointTable({ route }: { route: Route }) {
  const focused = usePlanUi((s) => s.focusedCheckpoint);
  const focus = usePlanUi((s) => s.focusCheckpoint);

  return (
    <section aria-labelledby="cp-heading">
      <h3 id="cp-heading" className="mb-1 text-sm font-semibold text-slate-900">
        {route.label} checkpoints <span className="font-normal text-slate-500">({route.checkpoints.length})</span>
      </h3>
      <div className="overflow-hidden rounded-xl ring-1 ring-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-2 py-1.5 font-medium">Mile</th>
              <th className="px-2 py-1.5 font-medium">ETA</th>
              <th className="px-2 py-1.5 font-medium">Wind</th>
              <th className="px-2 py-1.5 font-medium">Rain / Snow</th>
              <th className="px-2 py-1.5 font-medium">Risk</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {route.checkpoints.map((cp) => {
              const isFocused = focused?.routeId === route.id && focused.index === cp.index;
              const w = cp.weather;
              return (
                <tr
                  key={cp.index}
                  onClick={() => focus({ routeId: route.id, index: cp.index })}
                  className={`cursor-pointer ${isFocused ? "bg-blue-50" : "hover:bg-slate-50"}`}
                  title={cp.reasons.join("\n") || undefined}
                >
                  <td className="px-2 py-1.5 tabular-nums">{cp.distance_mi.toFixed(0)}</td>
                  <td className="px-2 py-1.5 whitespace-nowrap">{formatTime(cp.eta)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{w ? `${w.wind_mph.toFixed(0)} mph` : "—"}</td>
                  <td className="px-2 py-1.5 tabular-nums">
                    {w ? `${w.rain_in_hr.toFixed(2)} / ${w.snow_in_hr.toFixed(2)}` : "—"}
                  </td>
                  <td className="px-2 py-1.5">
                    <button
                      type="button"
                      className="rounded-full focus-visible:outline-2 focus-visible:outline-blue-600"
                      aria-label={`Show checkpoint at mile ${cp.distance_mi.toFixed(0)} on the map`}
                      onClick={(e) => {
                        e.stopPropagation();
                        focus({ routeId: route.id, index: cp.index });
                      }}
                    >
                      <RiskChip risk={cp.risk} size="xs" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Rain and snow in inches per hour. Times in your local time zone.</p>
    </section>
  );
}
