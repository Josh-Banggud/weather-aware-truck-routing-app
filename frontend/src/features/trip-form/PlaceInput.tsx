import { useEffect, useId, useState } from "react";

import type { Place } from "../../shared/api/types";
import { usePlaceSearch } from "../trip-plan/api";

interface PlaceInputProps {
  label: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
  error?: string;
  placeholder?: string;
}

/** Accessible combobox (WAI-ARIA pattern) with debounced server-side search. */
export function PlaceInput({ label, value, onChange, error, placeholder }: PlaceInputProps) {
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
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-700">
        {label}
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && data[active] ? `${id}-opt-${active}` : undefined}
        aria-invalid={Boolean(error)}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
          if (value) onChange(null);
        }}
        onFocus={() => setOpen(true)}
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
        className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-blue-600 ${
          error ? "border-red-500" : "border-slate-300"
        }`}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg bg-white py-1 text-sm shadow-lg ring-1 ring-slate-900/10"
        >
          {data.map((place, i) => (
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
              className={`cursor-pointer px-3 py-2 ${i === active ? "bg-blue-50 text-blue-900" : "text-slate-800"}`}
            >
              {place.label}
            </li>
          ))}
          {data.length === 0 && (
            <li className="px-3 py-2 text-slate-500">
              {isError ? "Search is unavailable right now" : isFetching ? "Searching…" : "No matches"}
            </li>
          )}
        </ul>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
