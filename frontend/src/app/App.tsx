import { useEffect, useRef, useState } from "react";

import { PlaybackBar } from "../features/forecast/PlaybackBar";
import { type MapPadding, MapView } from "../features/map/MapView";
import { RouteOptions } from "../features/routes/RouteOptions";
import { TripCard } from "../features/routes/TripCard";
import { IntervalPicker } from "../features/trip-form/IntervalPicker";
import { TripForm } from "../features/trip-form/TripForm";
import { type TripFormValues, toPlanInput } from "../features/trip-form/schema";
import { useHeatmap, usePlanTrip } from "../features/trip-plan/api";
import { usePlanUi } from "../features/trip-plan/store";
import type { Plan } from "../shared/api/types";
import { friendlyError } from "../shared/lib/errors";
import { useMediaQuery } from "../shared/lib/useMediaQuery";
import { BottomSheet } from "../shared/ui/BottomSheet";
import { SNAP_VH, type SheetSnap } from "../shared/ui/sheetSnap";

/** After this long, a pending request is probably a sleeping free-tier server waking up. */
const SLOW_REQUEST_MS = 6000;
/** Floating panel width: roomier on wide screens. */
const PANEL_PX = { desktop: 440, wide: 500 } as const;

export function App() {
  // Floating panel from 1024px; phones and portrait tablets get the bottom sheet.
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const isWide = useMediaQuery("(min-width: 1440px)");
  const panelPx = isWide ? PANEL_PX.wide : PANEL_PX.desktop;
  const [snap, setSnap] = useState<SheetSnap>("half");
  const [editing, setEditing] = useState(true);
  const [lastValues, setLastValues] = useState<TripFormValues | null>(null);
  const planTrip = usePlanTrip();
  const plan = planTrip.data;
  const heatmap = useHeatmap(plan?.plan_id);
  const slow = useSlowFlag(planTrip.isPending);

  useEffect(() => {
    if (!plan) return;
    usePlanUi.getState().reset(plan.recommendation.route_id);
    setEditing(false);
    if (!isDesktop) setSnap("half");
    // Only on a new plan; not when the viewport changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  const submit = (values: TripFormValues) => {
    setLastValues(values);
    planTrip.mutate(toPlanInput(values));
  };
  const changeInterval = (interval: TripFormValues["interval"]) => {
    if (!lastValues) return;
    submit({ ...lastValues, interval });
  };

  // Changing this resets the panel's scroll position (new plan, or switching form/results).
  const scrollKey = `${plan?.plan_id ?? "none"}-${editing}`;
  const asideScroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asideScroller.current) asideScroller.current.scrollTop = 0;
  }, [scrollKey]);

  const padding: MapPadding = isDesktop
    ? { top: 48, right: 72, bottom: plan ? 180 : 48, left: panelPx + 64 }
    : {
        top: plan ? 150 : 24,
        right: 28,
        bottom: Math.round((window.innerHeight * SNAP_VH.half) / 100) + 16,
        left: 28,
      };

  const panel = (
    <Panel
      plan={plan}
      editing={editing || !plan}
      onEdit={() => {
        setEditing(true);
        if (!isDesktop) setSnap("full");
      }}
      onCancelEdit={plan ? () => setEditing(false) : undefined}
      pending={planTrip.isPending}
      slow={slow}
      error={planTrip.error ? friendlyError(planTrip.error) : null}
      onSubmit={submit}
      interval={lastValues?.interval ?? 25}
      onIntervalChange={changeInterval}
    />
  );

  return (
    <div
      className={`relative h-dvh w-full overflow-hidden bg-slate-200 text-ink ${plan ? "has-playback" : ""}`}
      // Lets map attribution sit above the bottom sheet (see index.css).
      style={isDesktop ? undefined : ({ "--sheet-offset": `${SNAP_VH[snap]}dvh` } as React.CSSProperties)}
    >
      <MapView plan={plan} heatmap={heatmap.data} padding={padding} />

      {isDesktop ? (
        <aside
          aria-label="Trip planner"
          className="absolute top-4 left-4 z-20 flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-3xl bg-white shadow-[0_12px_40px_rgba(15,23,42,0.18)]"
          style={{ width: panelPx }}
        >
          <div ref={asideScroller} className="overflow-y-auto overscroll-contain px-5 pt-5 pb-6">
            {panel}
          </div>
        </aside>
      ) : (
        <BottomSheet snap={snap} onSnapChange={setSnap} label="Trip planner" scrollKey={scrollKey}>
          {panel}
        </BottomSheet>
      )}

      {plan && (
        <div
          className={`pointer-events-none absolute z-20 ${
            isDesktop
              ? "right-6 bottom-6 flex justify-center"
              : "inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))]"
          }`}
          style={isDesktop ? { left: panelPx + 48 } : undefined}
        >
          <div className="mx-auto w-full max-w-xl">
            <PlaybackBar
              plan={plan}
              heatmap={heatmap.data}
              loading={heatmap.isLoading}
              failed={heatmap.isError}
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface PanelProps {
  plan: Plan | undefined;
  editing: boolean;
  onEdit: () => void;
  onCancelEdit: (() => void) | undefined;
  pending: boolean;
  slow: boolean;
  error: string | null;
  onSubmit: (v: TripFormValues) => void;
  interval: TripFormValues["interval"];
  onIntervalChange: (v: TripFormValues["interval"]) => void;
}

function Panel(props: PanelProps) {
  const { plan, editing, onEdit, onCancelEdit, pending, slow, error, onSubmit, interval, onIntervalChange } =
    props;
  const selectedRouteId = usePlanUi((s) => s.selectedRouteId);
  const selected = plan?.routes.find((r) => r.id === selectedRouteId);

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <TruckIcon />
          Truck route planner
        </h1>
        {editing && onCancelEdit && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="text-sm font-medium text-slate-600 underline-offset-2 hover:text-ink hover:underline"
          >
            Back to routes
          </button>
        )}
        {plan && !editing && (
          <button
            type="button"
            onClick={onEdit}
            className="rounded-full bg-white px-3 py-1.5 text-sm font-medium text-ink shadow-sm ring-1 ring-slate-200 hover:ring-slate-400"
          >
            Edit trip
          </button>
        )}
      </header>

      {/* The form stays mounted so its values survive switching to the results view. */}
      <div hidden={!editing} className="space-y-3">
        {!plan && (
          <p className="text-2xl leading-tight font-semibold tracking-tight text-ink">
            Find the safest way there.
          </p>
        )}
        <TripForm onSubmit={onSubmit} submitting={pending} interval={interval} />
      </div>

      <div aria-live="polite" className="space-y-2 empty:hidden">
        {pending && slow && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            Still working. The first trip after a quiet spell can take up to a minute.
          </p>
        )}
        {error && !pending && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        )}
      </div>

      {plan && !editing && (
        <div className={`space-y-5 transition-opacity ${pending ? "pointer-events-none opacity-50" : ""}`}>
          {selected && <TripCard plan={plan} route={selected} />}
          <RouteOptions plan={plan} />
          {plan.warnings.length > 0 && (
            <ul className="space-y-1.5">
              {plan.warnings.map((w) => (
                <li key={w} className="rounded-xl bg-slate-100 px-3 py-2 text-xs leading-snug text-slate-600">
                  {w}
                </li>
              ))}
            </ul>
          )}
          <IntervalPicker value={interval} onChange={onIntervalChange} disabled={pending} />
        </div>
      )}
    </div>
  );
}

function TruckIcon() {
  return (
    <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-white">
      <svg viewBox="0 0 24 24" width="16" height="16">
        <path
          d="M2 16V7h11v9M13 10h4.5l3 3.5V16H13"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx="7" cy="17.5" r="1.8" fill="currentColor" />
        <circle cx="17" cy="17.5" r="1.8" fill="currentColor" />
      </svg>
    </span>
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
