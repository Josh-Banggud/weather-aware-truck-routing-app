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
import { usePlanUi } from "../trip-plan/store";
import { checkpointPopupHtml } from "./checkpointPopup";
import { checkpointsCollection, planBounds, routesCollection, trucksCollection } from "./geojson";
import { HeatmapFrames } from "./heatmapRaster";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const US_CENTER: [number, number] = [-98.5, 39.5];
const EMPTY = { type: "FeatureCollection" as const, features: [] };
const SELECTED_COLOR = "#1d4ed8";
const OTHER_COLOR = "#7c8a9a";

interface MapViewProps {
  plan: Plan | undefined;
  heatmap: Heatmap | undefined;
  /** Extra padding (px) when fitting the route, e.g. for the mobile bottom sheet. */
  fitPadding: { top: number; right: number; bottom: number; left: number };
}

export function MapView({ plan, heatmap, fitPadding }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const [ready, setReady] = useState(false);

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

  // --- New plan: data + fit bounds ---------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    source<GeoJSONSource>(map, "routes").setData(plan ? routesCollection(plan) : EMPTY);
    source<GeoJSONSource>(map, "checkpoints").setData(plan ? checkpointsCollection(plan) : EMPTY);
    popupRef.current?.remove();
    if (plan) {
      map.fitBounds(planBounds(plan), { padding: fitPadding, duration: 900, maxZoom: 10 });
    }
    // fitPadding is read at fit time only; refitting on every sheet drag would fight the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, ready]);

  // --- Selected route styling (paint properties only, no data upload) ---------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const sel = selectedRouteId ?? "";
    map.setPaintProperty("route-line", "line-color", [
      "case",
      ["==", ["get", "id"], sel],
      SELECTED_COLOR,
      OTHER_COLOR,
    ]);
    map.setPaintProperty("route-line", "line-width", [
      "case",
      ["==", ["get", "id"], sel],
      5.5,
      3.5,
    ]);
    map.setPaintProperty("route-line", "line-opacity", [
      "case",
      ["==", ["get", "id"], sel],
      1,
      0.75,
    ]);
    map.setLayoutProperty("route-line", "line-sort-key", [
      "case",
      ["==", ["get", "id"], sel],
      1,
      0,
    ]);
    map.setPaintProperty("checkpoints", "circle-radius", [
      "interpolate",
      ["linear"],
      ["zoom"],
      4,
      ["case", ["==", ["get", "routeId"], sel], 4.5, 2.5],
      10,
      ["case", ["==", ["get", "routeId"], sel], 8, 5],
    ]);
    map.setPaintProperty("checkpoints", "circle-opacity", [
      "case",
      ["==", ["get", "routeId"], sel],
      1,
      0.55,
    ]);
    map.setLayoutProperty("checkpoints", "circle-sort-key", [
      "case",
      ["==", ["get", "routeId"], sel],
      1,
      0,
    ]);
  }, [selectedRouteId, ready]);

  // --- Focused checkpoint: popup + fly -----------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    popupRef.current?.remove();
    if (!map || !ready || !plan || !focused) return;
    const route = plan.routes.find((r) => r.id === focused.routeId);
    const cp = route?.checkpoints[focused.index];
    if (!route || !cp) return;
    popupRef.current = new maplibregl.Popup({ maxWidth: "280px", offset: 10 })
      .setLngLat([cp.lon, cp.lat])
      .setHTML(checkpointPopupHtml(route.label, cp))
      .addTo(map);
    popupRef.current.on("close", () => {
      if (usePlanUi.getState().focusedCheckpoint === focused) {
        usePlanUi.getState().focusCheckpoint(null);
      }
    });
    if (!map.getBounds().contains([cp.lon, cp.lat])) {
      map.easeTo({ center: [cp.lon, cp.lat], duration: 600 });
    }
  }, [focused, plan, ready]);

  // --- Heatmap frame + truck markers (cheap: one image swap, 3 points) ------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const visible = Boolean(frames && showHeatmap);
    if (frames && visible) {
      const corners = frames.lattice.corners;
      const img = map.getSource("heatmap") as ImageSource | undefined;
      if (img) img.updateImage({ url: frames.frame(hour), coordinates: corners });
      else
        map.addSource("heatmap", { type: "image", url: frames.frame(hour), coordinates: corners });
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
    }
    if (map.getLayer("heatmap")) {
      map.setLayoutProperty("heatmap", "visibility", visible ? "visible" : "none");
    }
    source<GeoJSONSource>(map, "trucks").setData(
      plan && heatmap ? trucksCollection(plan, heatmap.start, hour) : EMPTY,
    );
  }, [frames, hour, showHeatmap, plan, heatmap, ready]);

  useEffect(() => {
    frames?.warmUp();
  }, [frames]);

  return <div ref={container} className="absolute inset-0" aria-label="Route map" role="region" />;
}

function source<T>(map: MapLibreMap, id: string): T {
  return map.getSource(id) as T;
}

function addSourcesAndLayers(map: MapLibreMap) {
  map.addSource("routes", { type: "geojson", data: EMPTY });
  map.addSource("checkpoints", { type: "geojson", data: EMPTY });
  map.addSource("trucks", { type: "geojson", data: EMPTY });

  map.addLayer({
    id: "route-casing",
    type: "line",
    source: "routes",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": "#ffffff", "line-width": 8, "line-opacity": 0.9 },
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
    paint: { "line-color": "#000", "line-width": 18, "line-opacity": 0 },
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
  map.addLayer({
    id: "trucks",
    type: "circle",
    source: "trucks",
    paint: {
      "circle-radius": 11,
      "circle-color": "#0f172a",
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 2,
      "circle-opacity": ["case", ["==", ["get", "status"], "en_route"], 1, 0.55],
    },
  });
  map.addLayer({
    id: "truck-labels",
    type: "symbol",
    source: "trucks",
    layout: {
      "text-field": ["get", "letter"],
      "text-size": 12,
      "text-font": ["Noto Sans Bold"],
      "text-allow-overlap": true,
    },
    paint: { "text-color": "#ffffff" },
  });
}
