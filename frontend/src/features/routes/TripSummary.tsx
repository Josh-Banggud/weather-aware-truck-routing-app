import type { Plan } from "../../shared/api/types";
import { formatLb, formatTime } from "../../shared/lib/format";

/** The planned trip, collapsed: from / to, departure and load, with a way back to the form. */
export function TripSummary({ plan, onEdit }: { plan: Plan; onEdit: () => void }) {
  return (
    <div className="flex items-stretch gap-3 rounded-2xl bg-slate-100 p-3">
      <span aria-hidden="true" className="flex flex-col items-center py-1.5">
        <span className="h-2.5 w-2.5 rounded-full border-[2.5px] border-ink bg-white" />
        <span className="w-px flex-1 bg-slate-400" />
        <span className="h-2.5 w-2.5 rounded-[2px] bg-ink" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">
          <span className="sr-only">From </span>
          {plan.origin.label}
        </p>
        <p className="mt-1.5 truncate text-sm font-medium text-ink">
          <span className="sr-only">To </span>
          {plan.destination.label}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          Leaves {formatTime(plan.departure_at)} · {formatLb(plan.load_lb)}
        </p>
      </div>
      <button
        type="button"
        onClick={onEdit}
        className="self-start rounded-full bg-white px-3 py-1.5 text-sm font-medium text-ink shadow-sm ring-1 ring-slate-200 hover:ring-slate-400"
      >
        Edit
      </button>
    </div>
  );
}
