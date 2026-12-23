export type SheetSnap = "peek" | "half" | "full";

/** Bottom sheet heights, as a percentage of the viewport height. */
export const SNAP_VH: Record<SheetSnap, number> = { peek: 22, half: 52, full: 92 };
