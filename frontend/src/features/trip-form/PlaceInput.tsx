import { useEffect, useId, useState } from "react";

import type { Place } from "../../shared/api/types";
import { usePlaceSearch } from "../trip-plan/api";

interface PlaceInputProps {
  label: string;
  kind: "origin" | "destination";
  value: Place | null;
  onChange: (place: Place | null) => void;
  invalid?: boolean;
  placeholder?: string;
}

/**
 * One row of the "from / to" card: trip-end marker, borderless input, results list.
 * Accessible combobox (WAI-ARIA pattern) with debounced server-side search.
 */
export function PlaceInput({ label, kind, value, onChange, invalid, placeholder }: PlaceInputProps) {
  const id = useId();
  const [text, setText] = useState(value?.label ?? "");
  const [debounced, setDebounced] = useState(text);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => setText(value?.label ?? ""), [value]);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(text), 250);
    return () => window.clearTimeout(t);
  }, [text]);

  const searching = open && text !== value?.label;
  const { data = [], isFetching, isError } = usePlaceSearch(searching ? debounced : "");
  const listId = `${id}-list`;
  const showList = searching && text.trim().length >= 2;

  const choose = (place: Place) => {
    onChange(place);
    setText(place.label);
    setOpen(false);
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="flex items-center gap-3 px-3">
        <span
          aria-hidden="true"
          className={`relative z-10 shrink-0 ${
            kind === "origin"
              ? "h-3 w-3 rounded-full border-[3px] border-ink bg-white"
              : "h-3 w-3 rounded-[3px] bg-ink"
          }`}
        />
        <input
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          enterKeyHint="search"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && data[active] ? `${id}-opt-${active}` : undefined}
          aria-invalid={invalid}
          placeholder={placeholder}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(0);
            if (value) onChange(null);
          }}
          onFocus={(e) => {
            setOpen(true);
            e.target.select();
          }}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (!showList || data.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => (a + 1) % data.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a - 1 + data.length) % data.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(data[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          className={`h-12 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-slate-500 ${
            invalid ? "placeholder:text-red-600" : ""
          }`}
        />
        {text && (
          <button
            type="button"
            onClick={() => {
              setText("");
              onChange(null);
              document.getElementById(id)?.focus();
            }}
            aria-label={`Clear ${label.toLowerCase()}`}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-ink"
          >
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-auto rounded-xl bg-white py-1 text-sm shadow-xl ring-1 ring-slate-900/10"
        >
          {data.map((place, i) => {
            const [name, ...rest] = place.label.split(", ");
            return (
              <li
                key={`${place.label}-${place.lat}-${place.lon}`}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(place);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 ${i === active ? "bg-slate-100" : ""}`}
              >
                <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100">
                  <svg viewBox="0 0 16 16" width="14" height="14">
                    <path
                      d="M8 15s5-4.6 5-8.5A5 5 0 0 0 3 6.5C3 10.4 8 15 8 15Z"
                      fill="none"
                      stroke="#475569"
                      strokeWidth="1.6"
                    />
                    <circle cx="8" cy="6.5" r="1.8" fill="#475569" />
                  </svg>
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">{name}</span>
                  {rest.length > 0 && <span className="block truncate text-xs text-slate-500">{rest.join(", ")}</span>}
                </span>
              </li>
            );
          })}
          {data.length === 0 && (
            <li className="px-3 py-3 text-slate-500">
              {isError ? "Search isn't available right now" : isFetching ? "Searching…" : "No places found"}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
