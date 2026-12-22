import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";

import { formatLb, localZone, toDateTimeLocal } from "../../shared/lib/format";
import { PlaceInput } from "./PlaceInput";
import { type TripFormValues, tripFormSchema } from "./schema";

const INTERVALS = [10, 25, 50] as const;

function defaultDeparture(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  return toDateTimeLocal(d);
}

interface TripFormProps {
  onSubmit: (values: TripFormValues) => void;
  /** Called when only the sampling interval changes, so results can refresh in place. */
  onIntervalChange: (values: TripFormValues) => void;
  submitting: boolean;
}

export function TripForm({ onSubmit, onIntervalChange, submitting }: TripFormProps) {
  const {
    control,
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<TripFormValues>({
    resolver: zodResolver(tripFormSchema),
    defaultValues: {
      origin: undefined,
      destination: undefined,
      departure: defaultDeparture(),
      loadLb: 40_000,
      interval: 25,
    },
  });

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <Controller
        control={control}
        name="origin"
        render={({ field }) => (
          <PlaceInput
            label="Origin"
            placeholder="City or address"
            value={field.value ?? null}
            onChange={field.onChange}
            error={errors.origin?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="destination"
        render={({ field }) => (
          <PlaceInput
            label="Destination"
            placeholder="City or address"
            value={field.value ?? null}
            onChange={field.onChange}
            error={errors.destination?.message}
          />
        )}
      />

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="departure" className="mb-1 block text-xs font-medium text-slate-700">
            Departure <span className="font-normal text-slate-500">({localZone()})</span>
          </label>
          <input
            id="departure"
            type="datetime-local"
            {...register("departure")}
            aria-invalid={Boolean(errors.departure)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-blue-600"
          />
          {errors.departure && <p className="mt-1 text-xs text-red-600">{errors.departure.message}</p>}
        </div>
        <div>
          <label htmlFor="load" className="mb-1 block text-xs font-medium text-slate-700">
            Load weight (lb)
          </label>
          <input
            id="load"
            type="number"
            inputMode="numeric"
            step={500}
            min={0}
            {...register("loadLb")}
            aria-invalid={Boolean(errors.loadLb)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-blue-600"
          />
          {errors.loadLb && <p className="mt-1 text-xs text-red-600">{errors.loadLb.message}</p>}
        </div>
      </div>
      <LoadHint control={control} />

      <fieldset>
        <legend className="mb-1 text-xs font-medium text-slate-700">Weather checkpoint every</legend>
        <Controller
          control={control}
          name="interval"
          render={({ field }) => (
            <div className="grid grid-cols-3 rounded-lg bg-slate-100 p-1" role="radiogroup">
              {INTERVALS.map((mi) => (
                <button
                  key={mi}
                  type="button"
                  role="radio"
                  aria-checked={field.value === mi}
                  onClick={() => {
                    if (field.value === mi) return;
                    field.onChange(mi);
                    const result = tripFormSchema.safeParse({ ...getValues(), interval: mi });
                    if (result.success) onIntervalChange(result.data);
                  }}
                  className={`rounded-md py-1.5 text-sm font-medium transition ${
                    field.value === mi ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {mi} mi
                </button>
              ))}
            </div>
          )}
        />
      </fieldset>

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 disabled:cursor-wait disabled:opacity-70"
      >
        {submitting ? "Planning routes…" : "Find safest route"}
      </button>
    </form>
  );
}

/** Explains which load rules apply to the entered weight. */
function LoadHint({ control }: { control: ReturnType<typeof useForm<TripFormValues>>["control"] }) {
  return (
    <Controller
      control={control}
      name="loadLb"
      render={({ field }) => {
        const lb = Number(field.value);
        if (!Number.isFinite(lb)) return <></>;
        let text = "Standard wind limits apply.";
        if (lb > 40_000) text = `${formatLb(lb)}: wind 35–44 mph counts as Severe; 45–54 mph is No Travel.`;
        else if (lb > 30_000) text = `${formatLb(lb)}: wind 45–54 mph counts as No Travel.`;
        return <p className="-mt-1 text-[11px] text-slate-500">{text}</p>;
      }}
    />
  );
}
