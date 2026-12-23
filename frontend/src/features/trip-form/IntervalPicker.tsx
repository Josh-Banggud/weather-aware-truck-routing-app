import { useId } from "react";

import type { TripFormValues } from "./schema";

const INTERVALS = [10, 25, 50] as const;
type Interval = TripFormValues["interval"];

interface IntervalPickerProps {
  value: Interval;
  onChange: (value: Interval) => void;
  disabled?: boolean;
}

/** Segmented control for the weather checkpoint spacing (native radios for keyboard support). */
export function IntervalPicker({ value, onChange, disabled }: IntervalPickerProps) {
  const name = useId();
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-1 text-xs font-medium text-slate-600">Check weather every</legend>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {INTERVALS.map((mi) => (
          <label
            key={mi}
            className={`cursor-pointer rounded-lg py-2 text-center text-sm font-medium transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink ${
              value === mi ? "bg-white text-ink shadow-sm" : "text-slate-600 hover:text-ink"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={mi}
              checked={value === mi}
              onChange={() => onChange(mi)}
              className="sr-only"
            />
            {mi} mi
          </label>
        ))}
      </div>
    </fieldset>
  );
}
