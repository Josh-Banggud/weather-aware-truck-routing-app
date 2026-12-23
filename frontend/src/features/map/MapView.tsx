import "maplibre-gl/dist/maplibre-gl.css";

import maplibregl, {
  type GeoJSONSource,
  type ImageSource,
  type Map as MapLibreMap,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Heatmap, Plan } from "../../shared/api/types";
import { RISK_COLOR } from "../../shared/lib/risk";
import { elapsedAtHour, positionAt } from "../forecast/timeline";
import { usePlanUi } from "../trip-plan/store";
import { checkpointPopupHtml } from "./checkpointPopup";
import { checkpointsCollection, planBounds, routesCollection } from "./geojson";
import { HeatmapFrames } from "./heatmapRaster";
import { createEndpointMarker, createTruckMarker, RecenterControl, type TruckMarkerEl } from "./markers";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const US_CENTER: [number, number] = [-98.5, 39.5];
const EMPTY = { type: "FeatureCollection" as const, features: [] };
const SELECTED_COLOR = "#111827";
const OTHER_COLOR = "#9aa4b2";

export interface MapPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface MapViewProps {
  plan: Plan | undefined;
  heatmap: Heatmap | undefined;
  /** Space covered by floating panels, so the trip is fitted into the visible part of the map. */
  padding: MapPadding;
}

export function MapView({ plan, heatmap, padding }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const trucksRef = useRef<Array<{ marker: maplibregl.Marker; el: TruckMarkerEl; routeId: string }>>([]);
  const endsRef = useRef<maplibregl.Marker[]>([]);
  const paddingRef = useRef(padding);
  const planRef = useRef(plan);
  const [ready, setReady] = useState(false);

  paddingRef.current = padding;
  planRef.current = plan;

  const selectedRouteId = usePlanUi((s) => s.selectedRouteId);
  const focused = usePlanUi((s) => s.focusedCheckpoint);
  const hour = usePlanUi((s) => s.hour);
  const showHeatmap = usePlanUi((s) => s.showHeatmap);

  const frames = useMemo(
    () => (heatmap && heatmap.points.length > 0 ? new HeatmapFrames(heatmap) : null),
    [heatmap],
  );

  // --- Create the map once ----------------------------------------------------
  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      center: US_CENTER,
      zoom: 3.3,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(
      new RecenterControl(() => {
        const p = planRef.current;
        if (p) map.fitBounds(planBounds(p), { padding: paddingRef.current, duration: 700, maxZoom: 10 });
      }),
      "top-right",
    );
    map.on("load", () => {
      addSourcesAndLayers(map);
      setReady(true);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // --- Interactions --------------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const { selectRoute, focusCheckpoint } = usePlanUi.getState();

    const onRouteClick = (e: MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.id;
      if (id) selectRoute(id);
    };
    const onCheckpointClick = (e: MapLayerMouseEvent) => {
      e.originalEvent.stopPropagation();
      const p = e.features?.[0]?.properties;
      if (p) focusCheckpoint({ routeId: p.routeId, index: Number(p.index) });
    };
    const pointer = () => (map.getCanvas().style.cursor = "pointer");
    const reset = () => (map.getCanvas().style.cursor = "");

    map.on("click", "route-hit", onRouteClick);
    map.on("click", "checkpoints", onCheckpointClick);
    for (const layer of ["route-hit", "checkpoints"]) {
      map.on("mouseenter", layer, pointer);
      map.on("mouseleave", layer, reset);
    }
    return () => {
      map.off("click", "route-hit", onRouteClick);
      map.off("click", "checkpoints", onCheckpointClick);
      for (const layer of ["route-hit", "checkpoints"]) {
        map.off("mouseenter", layer, pointer);
        map.off("mouseleave", layer, reset);
      }
    };
  }, [ready]);

  // --- New plan: data, trip-end pins, truck markers, fit ------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    source<GeoJSONSource>(map, "routes").setData(plan ? routesCollection(plan) : EMPTY);
    source<GeoJSONSource>(map, "checkpoints").setData(plan ? checkpointsCollection(plan) : EMPTY);
    popupRef.current?.remove();

    for (const m of endsRef.current) m.remove();
    for (const t of trucksRef.current) t.marker.remove();
    endsRef.current = [];
    trucksRef.current = [];
    if (!plan) return;

    endsRef.current = [
      new maplibregl.Marker({ element: createEndpointMarker("origin", plan.origin.label) })
        .setLngLat([plan.origin.lon, plan.origin.lat])
        .addTo(map),
      new maplibregl.Marker({ element: createEndpointMarker("destination", plan.destination.label) })
        .setLngLat([plan.destination.lon, plan.destination.lat])
        .addTo(map),
    ];
    trucksRef.current = plan.routes.map((r) => {
      const el = createTruckMarker(r.label.slice(-1), r.label);
      el.root.addEventListener("click", () => usePlanUi.getState().selectRoute(r.id));
      const marker = new maplibregl.Marker({ element: el.root })
        .setLngLat(r.geometry[0] as [number, number])
        .addTo(map);
      return { marker, el, routeId: r.id };
    });
    map.fitBounds(planBounds(plan), { padding: paddingRef.current, duration: 900, maxZoom: 10 });
  }, [plan, ready]);

  // --- Selected route styling (paint properties only, no data upload) ---------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const sel = selectedRouteId ?? "";
    const isSel = ["==", ["get", "id"], sel];
    map.setPaintProperty("route-line", "line-color", ["case", isSel, SELECTED_COLOR, OTHER_COLOR]);
    map.setPaintProperty("route-line", "line-width", [
      "interpolate",
      ["linear"],
      ["zoom"],
      4,
      ["case", isSel, 4.5, 3],
      10,
      ["case", isSel, 7, 4.5],
    ]);
    map.setPaintProperty("route-casing", "line-width", [
      "interpolate",
      ["linear"],
      ["zoom"],
      4,
      ["case", isSel, 8, 5],
      10,
      ["case", isSel, 11, 7.5],
    ]);
    map.setLayoutProperty("route-line", "line-sort-key", ["case", isSel, 1, 0]);
    map.setLayoutProperty("route-casing", "line-sort-key", ["case", isSel, 1, 0]);
    const cpSel = ["==", ["get", "routeId"], sel];
    map.setPaintProperty("checkpoints", "circle-radius", [
      "interpolate",
      ["linear"],
      ["zoom"],
      4,
      ["case", cpSel, 4.5, 2.5],
      10,
      ["case", cpSel, 8, 4.5],
    ]);
    map.setPaintProperty("checkpoints", "circle-opacity", ["case", cpSel, 1, 0.5]);
    map.setPaintProperty("checkpoints", "circle-stroke-opacity", ["case", cpSel, 1, 0.5]);
    map.setLayoutProperty("checkpoints", "circle-sort-key", ["case", cpSel, 1, 0]);
  }, [selectedRouteId, ready]);

  // --- Focused checkpoint: popup + pan ------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    popupRef.current?.remove();
    if (!map || !ready || !plan || !focused) return;
    const route = plan.routes.find((r) => r.id === focused.routeId);
    const cp = route?.checkpoints[focused.index];
    if (!route || !cp) return;
    popupRef.current = new maplibregl.Popup({ maxWidth: "280px", offset: 12 })
      .setLngLat([cp.lon, cp.lat])
      .setHTML(checkpointPopupHtml(route.label, cp))
      .addTo(map);
    popupRef.current.on("close", () => {
      if (usePlanUi.getState().focusedCheckpoint === focused) usePlanUi.getState().focusCheckpoint(null);
    });
    map.easeTo({ center: [cp.lon, cp.lat], padding: paddingRef.current, duration: 600 });
  }, [focused, plan, ready]);

  // --- Heatmap frame (one image swap per slider step) ----------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const visible = Boolean(frames && showHeatmap);
    if (frames && visible) {
      const corners = frames.lattice.corners;
      const img = map.getSource("heatmap") as ImageSource | undefined;
      if (img) img.updateImage({ url: frames.frame(hour), coordinates: corners });
      else map.addSource("heatmap", { type: "image", url: frames.frame(hour), coordinates: corners });
      if (!map.getLayer("heatmap")) {
        map.addLayer(
          {
            id: "heatmap",
            type: "raster",
            source: "heatmap",
            paint: { "raster-resampling": "linear", "raster-fade-duration": 0, "raster-opacity": 0.85 },
          },
          "route-casing",
        );
      }
      const outline: GeoJSON.Feature = {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: frames.ring },
      };
      const area = map.getSource("heatmap-area") as GeoJSONSource | undefined;
      if (area) area.setData(outline);
      else map.addSource("heatmap-area", { type: "geojson", data: outline });
      if (!map.getLayer("heatmap-area")) {
        // The edge of the forecast area, so it reads as a deliberate boundary.
        map.addLayer(
          {
            id: "heatmap-area",
            type: "line",
            source: "heatmap-area",
            paint: { "line-color": "#111827", "line-opacity": 0.55, "line-width": 1.5 },
          },
          "route-casing",
        );
      }
    }
    for (const id of ["heatmap", "heatmap-area"]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
    }
  }, [frames, hour, showHeatmap, ready]);

  // --- Truck markers follow the slider (three DOM updates) -----------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !plan) return;
    const elapsed = heatmap ? elapsedAtHour(heatmap.start, plan.departure_at, hour) : 0;
    for (const t of trucksRef.current) {
      const route = plan.routes.find((r) => r.id === t.routeId);
      if (!route) continue;
      const pos = positionAt(route.geometry, route.elapsed_s, elapsed);
      t.marker.setLngLat(pos.lngLat);
      t.el.update({ bearing: pos.bearing, status: pos.status, selected: t.routeId === selectedRouteId });
      // Selected truck on top of the others.
      t.marker.getElement().style.zIndex = t.routeId === selectedRouteId ? "3" : "2";
    }
  }, [plan, heatmap, hour, selectedRouteId, ready]);

  useEffect(() => {
    frames?.warmUp();
  }, [frames]);

  // MapLibre sets `position: relative` on its container, so it must not be the absolutely
  // positioned element itself, or it collapses to its 300px default height.
  return (
    <div className="absolute inset-0">
      <div ref={container} className="h-full w-full" aria-label="Route map" role="region" />
    </div>
  );
}

function source<T>(map: MapLibreMap, id: string): T {
  return map.getSource(id) as T;
}

function addSourcesAndLayers(map: MapLibreMap) {
  map.addSource("routes", { type: "geojson", data: EMPTY });
  map.addSource("checkpoints", { type: "geojson", data: EMPTY });

  map.addLayer({
    id: "route-casing",
    type: "line",
    source: "routes",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.95 },
  });
  map.addLayer({
    id: "route-line",
    type: "line",
    source: "routes",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": OTHER_COLOR, "line-width": 4 },
  });
  // Wide invisible line so routes are easy to tap on touch screens.
  map.addLayer({
    id: "route-hit",
    type: "line",
    source: "routes",
    paint: { "line-color": "#000", "line-width": 22, "line-opacity": 0 },
  });
  map.addLayer({
    id: "checkpoints",
    type: "circle",
    source: "checkpoints",
    paint: {
      "circle-color": [
        "match",
        ["get", "risk"],
        "low",
        RISK_COLOR.low,
        "moderate",
        RISK_COLOR.moderate,
        "high",
        RISK_COLOR.high,
        "severe",
        RISK_COLOR.severe,
        "no_travel",
        RISK_COLOR.no_travel,
        RISK_COLOR.unknown,
      ],
      "circle-radius": 5,
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 1.5,
    },
  });
}
