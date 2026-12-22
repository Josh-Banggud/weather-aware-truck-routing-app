import { useEffect } from "react";

import type { Heatmap } from "../../shared/api/types";
import { formatTime } from "../../shared/lib/format";
import { HEAT_STOPS } from "../../shared/lib/risk";
import { usePlanUi } from "../trip-plan/store";
import { sliderMoment } from "./timeline";

const PLAY_STEP_MS = 450;

interface ForecastSliderProps {
  heatmap: Heatmap | undefined;
  loading: boolean;
  error: string | null;
}

export function ForecastSlider({ heatmap, loading, error }: ForecastSliderProps) {
  const hour = usePlanUi((s) => s.hour);
  const playing = usePlanUi((s) => s.playing);
  const showHeatmap = usePlanUi((s) => s.showHeatmap);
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

  return (
    <div className="pointer-events-auto rounded-xl bg-white/95 p-3 shadow-lg ring-1 ring-slate-900/10 backdrop-blur">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!heatmap}
          aria-label={playing ? "Pause forecast animation" : "Play forecast animation"}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900 text-white disabled:opacity-40"
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold text-slate-900">
              {heatmap ? `Departure +${hour} h` : "Weather forecast"}
            </span>
            <span className="truncate text-slate-600">
              {heatmap
                ? formatTime(sliderMoment(heatmap.start, hour))
                : loading
                  ? "Loading corridor forecast…"
                  : (error ?? "")}
            </span>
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
            aria-label="Forecast hour after departure"
            aria-valuetext={heatmap ? `${hour} hours after departure` : undefined}
            className="mt-1 w-full accent-slate-900"
          />
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-slate-600">
        <HeatLegend />
        <label className="flex shrink-0 items-center gap-1.5">
          <input type="checkbox" checked={showHeatmap} onChange={toggleHeatmap} className="accent-slate-900" />
          Heatmap
        </label>
      </div>
      <p className="mt-1 text-[11px] leading-snug text-slate-500">
        The heatmap shows one moment for the whole corridor; trucks show where each route would be
        then. Checkpoint colours use the weather at each checkpoint's own ETA.
      </p>
    </div>
  );
}

function HeatLegend() {
  const gradient = HEAT_STOPS.map(([score, [r, g, b, a]]) => `rgba(${r},${g},${b},${Math.max(a, 0.08)}) ${(score / 40) * 100}%`).join(", ");
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <span>Low</span>
      <span className="h-2 flex-1 rounded-full" style={{ background: `linear-gradient(to right, ${gradient})` }} />
      <span>No Travel</span>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M3 1.5v11l9-5.5z" fill="currentColor" />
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
