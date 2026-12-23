import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { type Control, Controller, useForm, useWatch } from "react-hook-form";

import { localZone, toDateTimeLocal } from "../../shared/lib/format";
import { IntervalPicker } from "./IntervalPicker";
import { PlaceInput } from "./PlaceInput";
import { type TripFormValues, tripFormSchema } from "./schema";

function defaultDeparture(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  return toDateTimeLocal(d);
}

interface TripFormProps {
  onSubmit: (values: TripFormValues) => void;
  submitting: boolean;
  /** Interval chosen elsewhere (the results view); kept in sync so the next plan uses it. */
  interval: TripFormValues["interval"];
}

export function TripForm({ onSubmit, submitting, interval }: TripFormProps) {
  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<TripFormValues>({
    resolver: zodResolver(tripFormSchema),
    defaultValues: {
      origin: undefined,
      destination: undefined,
      departure: defaultDeparture(),
      loadLb: 40_000,
      interval,
    },
  });

  useEffect(() => setValue("interval", interval), [interval, setValue]);

  const placeError = errors.origin?.message ?? errors.destination?.message;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {/* From / to card with the connecting line between the trip ends. */}
      <div className="relative rounded-2xl bg-slate-100">
        <span aria-hidden="true" className="absolute top-6 bottom-6 left-[17.5px] w-px bg-slate-400" />
        <Controller
          control={control}
          name="origin"
          render={({ field }) => (
            <PlaceInput
              kind="origin"
              label="Origin"
              placeholder="Pickup city or address"
              value={field.value ?? null}
              onChange={field.onChange}
              invalid={Boolean(errors.origin)}
            />
          )}
        />
        <div aria-hidden="true" className="ml-10 h-px bg-slate-200" />
        <Controller
          control={control}
          name="destination"
          render={({ field }) => (
            <PlaceInput
              kind="destination"
              label="Destination"
              placeholder="Where to?"
              value={field.value ?? null}
              onChange={field.onChange}
              invalid={Boolean(errors.destination)}
            />
          )}
        />
      </div>
      {placeError && (
        <p role="alert" className="-mt-2 text-sm text-red-600">
          {placeError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-[1.35fr_1fr]">
        <Field label={`Leave at · ${localZone()}`} htmlFor="departure" error={errors.departure?.message}>
          <input
            id="departure"
            type="datetime-local"
            {...register("departure")}
            aria-invalid={Boolean(errors.departure)}
            className="h-11 w-full min-w-0 rounded-xl bg-slate-100 px-3 text-sm text-ink outline-none focus:ring-2 focus:ring-ink"
          />
        </Field>
        <Field label="Load weight" htmlFor="load" error={errors.loadLb?.message}>
          <div className="flex h-11 items-center rounded-xl bg-slate-100 pr-3 focus-within:ring-2 focus-within:ring-ink">
            <input
              id="load"
              type="number"
              inputMode="numeric"
              step={500}
              min={0}
              {...register("loadLb")}
              aria-invalid={Boolean(errors.loadLb)}
              aria-describedby="load-hint"
              className="h-full w-full min-w-0 bg-transparent px-3 text-sm text-ink tabular-nums outline-none"
            />
            <span className="text-sm text-slate-500">lb</span>
          </div>
        </Field>
      </div>
      <LoadHint control={control} />

      <Controller
        control={control}
        name="interval"
        render={({ field }) => <IntervalPicker value={field.value} onChange={field.onChange} />}
      />

      <button
        type="submit"
        disabled={submitting}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink text-[15px] font-semibold text-white transition hover:bg-black active:scale-[0.99] disabled:cursor-wait disabled:opacity-80"
      >
        {submitting && (
          <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
        )}
        {submitting ? "Checking routes and weather…" : "See routes"}
      </button>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-slate-600">
        {label}
      </label>
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** Says which load rules apply to the weight entered. */
function LoadHint({ control }: { control: Control<TripFormValues> }) {
  const lb = Number(useWatch({ control, name: "loadLb" }));
  let text = "Up to 30,000 lb: the standard wind limits apply.";
  if (lb > 40_000) text = "Over 40,000 lb: 35–44 mph wind counts as Severe, 45 mph or more as No Travel.";
  else if (lb > 30_000) text = "Over 30,000 lb: 45 mph wind or more counts as No Travel.";
  return (
    <p id="load-hint" className="-mt-2 text-xs leading-snug text-slate-500">
      {Number.isFinite(lb) ? text : ""}
    </p>
  );
}
