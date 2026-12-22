import { useEffect, useState } from "react";

import { ForecastSlider } from "../features/forecast/ForecastSlider";
import { MapView } from "../features/map/MapView";
import { CheckpointTable } from "../features/routes/CheckpointTable";
import { RecommendationBanner, RouteList } from "../features/routes/RouteList";
import { TripForm } from "../features/trip-form/TripForm";
import { type TripFormValues, toPlanInput } from "../features/trip-form/schema";
import { useHeatmap, usePlanTrip } from "../features/trip-plan/api";
import { usePlanUi } from "../features/trip-plan/store";
import type { Plan } from "../shared/api/types";
import { BottomSheet, type SheetSnap } from "../shared/ui/BottomSheet";
import { useMediaQuery } from "../shared/lib/useMediaQuery";

/** After this long, a pending request is probably a sleeping free-tier server waking up. */
const SLOW_REQUEST_MS = 6000;

export function App() {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [snap, setSnap] = useState<SheetSnap>("half");
  const planTrip = usePlanTrip();
  const plan = planTrip.data;
  const heatmap = useHeatmap(plan?.plan_id);
  const slow = useSlowFlag(planTrip.isPending);

  useEffect(() => {
    if (!plan) return;
    usePlanUi.getState().reset(plan.recommendation.route_id);
    if (!isDesktop) setSnap("peek");
    // Only on a new plan; not when the viewport changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  const submit = (values: TripFormValues) => planTrip.mutate(toPlanInput(values));
  const changeInterval = (values: TripFormValues) => {
    if (plan) planTrip.mutate(toPlanInput(values));
  };

  const panel = (
    <Panel
      plan={plan}
      pending={planTrip.isPending}
      slow={slow}
      error={planTrip.error?.message ?? null}
      onSubmit={submit}
      onIntervalChange={changeInterval}
    />
  );

  const fitPadding = isDesktop
    ? { top: 60, right: 60, bottom: 220, left: 60 }
    : { top: 40, right: 30, bottom: Math.round(window.innerHeight * 0.45), left: 30 };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-slate-100 text-slate-900">
      {isDesktop && (
        <aside className="z-10 flex w-[420px] shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white px-5 pb-8">
          {panel}
        </aside>
      )}
      <main className="relative min-w-0 flex-1">
        <MapView plan={plan} heatmap={heatmap.data} fitPadding={fitPadding} />
        {plan && (
          <div
            className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center px-3 ${
              isDesktop ? "bottom-6" : "top-3"
            }`}
          >
            <div className="w-full max-w-xl">
              <ForecastSlider
                heatmap={heatmap.data}
                loading={heatmap.isLoading}
                error={heatmap.error ? "Forecast unavailable" : null}
              />
            </div>
          </div>
        )}
      </main>
      {!isDesktop && (
        <BottomSheet snap={snap} onSnapChange={setSnap} label="Trip planner">
          {panel}
        </BottomSheet>
      )}
    </div>
  );
}

interface PanelProps {
  plan: Plan | undefined;
  pending: boolean;
  slow: boolean;
  error: string | null;
  onSubmit: (v: TripFormValues) => void;
  onIntervalChange: (v: TripFormValues) => void;
}

function Panel({ plan, pending, slow, error, onSubmit, onIntervalChange }: PanelProps) {
  const selectedRouteId = usePlanUi((s) => s.selectedRouteId);
  const selected = plan?.routes.find((r) => r.id === selectedRouteId);

  return (
    <div className="space-y-4">
      <header className="pt-4">
        <h1 className="text-lg font-bold tracking-tight text-slate-900">Weather-aware truck routing</h1>
        <p className="text-sm text-slate-600">
          Compare three routes by forecast wind, rain and snow at the time you'll be there.
        </p>
      </header>

      <TripForm onSubmit={onSubmit} onIntervalChange={onIntervalChange} submitting={pending} />

      <div aria-live="polite" className="space-y-2">
        {pending && slow && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
            Still working… If the app has been idle, the server may be waking up (up to a minute).
          </p>
        )}
        {error && !pending && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
            {error}
          </p>
        )}
      </div>

      {plan && (
        <div className={`space-y-4 transition-opacity ${pending ? "opacity-50" : ""}`}>
          <RecommendationBanner plan={plan} />
          {plan.warnings.map((w) => (
            <p key={w} className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 ring-1 ring-slate-200">
              {w}
            </p>
          ))}
          <RouteList plan={plan} />
          {selected && <CheckpointTable route={selected} />}
        </div>
      )}
    </div>
  );
}

function useSlowFlag(active: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!active) return;
    const t = window.setTimeout(() => setSlow(true), SLOW_REQUEST_MS);
    return () => window.clearTimeout(t);
  }, [active]);
  return slow;
}
