/** DOM elements for MapLibre HTML markers (trucks, trip ends) and the recenter control. */
import type { IControl } from "maplibre-gl";

import type { TruckStatus } from "../forecast/timeline";

const ARROW_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 2.5 19.5 20 12 16 4.5 20z" fill="currentColor"/></svg>`;

export interface TruckMarkerEl {
  root: HTMLDivElement;
  update: (opts: { bearing: number; status: TruckStatus; selected: boolean }) => void;
}

export function createTruckMarker(letter: string, label: string): TruckMarkerEl {
  const root = document.createElement("div");
  root.className = "truck-marker";
  root.setAttribute("role", "img");
  root.innerHTML = `<span class="truck-marker__disc"><span class="truck-marker__arrow">${ARROW_SVG}</span></span><span class="truck-marker__tag">${letter}</span>`;
  const arrow = root.querySelector<HTMLSpanElement>(".truck-marker__arrow")!;
  const statusText: Record<TruckStatus, string> = {
    not_departed: "waiting to depart",
    en_route: "on the road",
    arrived: "arrived",
  };
  return {
    root,
    update({ bearing, status, selected }) {
      arrow.style.transform = `rotate(${bearing}deg)`;
      root.dataset.selected = String(selected);
      root.dataset.status = status;
      root.setAttribute("aria-label", `${label} truck, ${statusText[status]}`);
    },
  };
}

export function createEndpointMarker(kind: "origin" | "destination", label: string): HTMLDivElement {
  const el = document.createElement("div");
  el.className = `trip-end trip-end--${kind}`;
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", `${kind === "origin" ? "Origin" : "Destination"}: ${label}`);
  el.title = label;
  return el;
}

/** "Fit the trip" button that stacks with MapLibre's own controls. */
export class RecenterControl implements IControl {
  private container: HTMLDivElement | null = null;
  private readonly onClick: () => void;

  constructor(onClick: () => void) {
    this.onClick = onClick;
  }

  onAdd(): HTMLElement {
    this.container = document.createElement("div");
    this.container.className = "maplibregl-ctrl maplibregl-ctrl-group";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "recenter-btn";
    button.title = "Show the whole trip";
    button.setAttribute("aria-label", "Show the whole trip");
    button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="3.2" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
    button.addEventListener("click", this.onClick);
    this.container.appendChild(button);
    return this.container;
  }

  onRemove(): void {
    this.container?.remove();
    this.container = null;
  }
}
