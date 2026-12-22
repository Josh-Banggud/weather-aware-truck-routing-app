import { create } from "zustand";

/** UI state that several distant components share (map, cards, slider). */
interface PlanUiState {
  selectedRouteId: string | null;
  focusedCheckpoint: { routeId: string; index: number } | null;
  hour: number;
  playing: boolean;
  showHeatmap: boolean;
  selectRoute: (id: string | null) => void;
  focusCheckpoint: (cp: { routeId: string; index: number } | null) => void;
  setHour: (hour: number) => void;
  setPlaying: (playing: boolean) => void;
  toggleHeatmap: () => void;
  reset: (selectedRouteId: string) => void;
}

export const usePlanUi = create<PlanUiState>((set) => ({
  selectedRouteId: null,
  focusedCheckpoint: null,
  hour: 0,
  playing: false,
  showHeatmap: true,
  selectRoute: (selectedRouteId) => set({ selectedRouteId, focusedCheckpoint: null }),
  focusCheckpoint: (focusedCheckpoint) => set({ focusedCheckpoint }),
  setHour: (hour) => set({ hour }),
  setPlaying: (playing) => set({ playing }),
  toggleHeatmap: () => set((s) => ({ showHeatmap: !s.showHeatmap })),
  reset: (selectedRouteId) =>
    set({ selectedRouteId, focusedCheckpoint: null, hour: 0, playing: false }),
}));
