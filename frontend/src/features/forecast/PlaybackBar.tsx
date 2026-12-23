import { useEffect } from "react";

import type { Heatmap, Plan } from "../../shared/api/types";
import { formatMiles, formatTime } from "../../shared/lib/format";
import { HEAT_STOPS } from "../../shared/lib/risk";
import { usePlanUi } from "../trip-plan/store";
import { elapsedAtHour, milesAt, positionAt, sliderMoment } from "./timeline";

const PLAY_STEP_MS = 450;

interface PlaybackBarProps {
  plan: Plan;
  heatmap: Heatmap | undefined;
  loading: boolean;
  failed: boolean;
}

/**
 * Trip playback, like a fleet-tracking timeline: scrub 0–48 h after departure to move
 * the trucks along their routes and the weather heatmap with them.
 */
export function PlaybackBar({ plan, heatmap, loading, failed }: PlaybackBarProps) {
  const hour = usePlanUi((s) => s.hour);
  const playing = usePlanUi((s) => s.playing);
  const showHeatmap = usePlanUi((s) => s.showHeatmap);
  const selectedRouteId = usePlanUi((s) => s.selectedRouteId);
  const { setHour, setPlaying, toggleHeatmap } = usePlanUi.getState();
  const maxHour = heatmap ? heatmap.hours - 1 : 48;

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      const next = usePlanUi.getState().hour + 1;
      if (next > maxHour) usePlanUi.getState().setPlaying(false);
      else usePlanUi.getState().setHour(next);
    }, PLAY_STEP_MS);
    return () => window.clearInterval(id);
  }, [playing, maxHour]);

  const togglePlay = () => {
    if (!playing && hour >= maxHour) setHour(0);
    setPlaying(!playing);
  };

  const route = plan.routes.find((r) => r.id === selectedRouteId);
  let status = "";
  if (heatmap && route) {
    const elapsed = elapsedAtHour(heatmap.start, plan.departure_at, hour);
    const pos = positionAt(route.geometry, route.elapsed_s, elapsed);
    status =
      pos.status === "not_departed"
        ? `${route.label} · not left yet`
        : pos.status === "arrived"
          ? `${route.label} · arrived`
          : `${route.label} · ${Math.round(milesAt(route.checkpoints, elapsed))}/${formatMiles(route.distance_mi)}`;
  }

  return (
    <div className="pointer-events-auto rounded-2xl bg-white/95 p-3 shadow-[0_8px_30px_rgba(15,23,42,0.16)] ring-1 ring-slate-900/5 backdrop-blur">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!heatmap}
          aria-label={playing ? "Pause trip playback" : "Play trip playback"}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-white transition hover:bg-black disabled:opacity-40"
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <p className="truncate text-sm">
              {heatmap ? (
                <>
                  <span className="font-semibold text-ink">{formatTime(sliderMoment(heatmap.start, hour))}</span>
                  <span className="text-slate-500"> · +{hour} h</span>
                </>
              ) : (
                <span className="text-slate-500">
                  {failed ? "Weather map unavailable" : loading ? "Loading weather map…" : ""}
                </span>
              )}
            </p>
            <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={showHeatmap} onChange={toggleHeatmap} className="h-4 w-4 accent-ink" />
              Weather
            </label>
          </div>
          <input
            type="range"
            min={0}
            max={maxHour}
            step={1}
            value={hour}
            disabled={!heatmap}
            onChange={(e) => {
              setPlaying(false);
              setHour(Number(e.target.value));
            }}
            aria-label="Hours after departure"
            aria-valuetext={heatmap ? `${hour} hours after departure, ${status}` : undefined}
            className="playback-range mt-1.5 w-full"
          />
        </div>
      </div>
      <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-600">
        <HeatLegend />
        <p className="shrink-0 font-medium tabular-nums" aria-live="off">
          {status}
        </p>
      </div>
    </div>
  );
}

function HeatLegend() {
  const gradient = HEAT_STOPS.map(
    ([score, [r, g, b, a]]) => `rgba(${r},${g},${b},${Math.max(a, 0.12)}) ${(score / 40) * 100}%`,
  ).join(", ");
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2" title="Weather risk at the selected hour">
      <span>Low</span>
      <span
        aria-hidden="true"
        className="h-1.5 min-w-8 flex-1 rounded-full"
        style={{ background: `linear-gradient(to right, ${gradient})` }}
      />
      <span className="whitespace-nowrap">No Travel</span>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M3.5 1.5v11l9-5.5z" fill="currentColor" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M3 1.5h3v11H3zM8 1.5h3v11H8z" fill="currentColor" />
    </svg>
  );
}
