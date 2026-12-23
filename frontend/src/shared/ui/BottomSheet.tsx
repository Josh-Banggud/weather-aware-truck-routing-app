import { type ReactNode, useEffect, useRef, useState } from "react";

import { SNAP_VH, type SheetSnap } from "./sheetSnap";

export type { SheetSnap };
const ORDER: SheetSnap[] = ["peek", "half", "full"];

interface BottomSheetProps {
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  children: ReactNode;
  label: string;
  /** Changing this scrolls the sheet's content back to the top. */
  scrollKey?: string;
}

/**
 * Mobile bottom sheet with three snap points. Drag the handle (or tap it) to
 * resize; the map stays usable above it, like common map apps.
 */
export function BottomSheet({ snap, onSnapChange, children, label, scrollKey }: BottomSheetProps) {
  const [dragVh, setDragVh] = useState<number | null>(null);
  const start = useRef<{ y: number; vh: number; moved: boolean } | null>(null);
  const height = dragVh ?? SNAP_VH[snap];
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [scrollKey]);

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    start.current = { y: e.clientY, vh: SNAP_VH[snap], moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const deltaVh = ((start.current.y - e.clientY) / window.innerHeight) * 100;
    if (Math.abs(deltaVh) > 1) start.current.moved = true;
    setDragVh(Math.min(95, Math.max(10, start.current.vh + deltaVh)));
  };
  const onPointerUp = () => {
    if (!start.current) return;
    if (!start.current.moved) {
      // Tap: cycle up, or collapse from full.
      const i = ORDER.indexOf(snap);
      onSnapChange(ORDER[(i + 1) % ORDER.length]);
    } else if (dragVh !== null) {
      const nearest = ORDER.reduce((a, b) =>
        Math.abs(SNAP_VH[b] - dragVh) < Math.abs(SNAP_VH[a] - dragVh) ? b : a,
      );
      onSnapChange(nearest);
    }
    start.current = null;
    setDragVh(null);
  };

  return (
    <section
      aria-label={label}
      className={`fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-2xl bg-white shadow-[0_-8px_30px_rgba(15,23,42,0.18)] ${
        dragVh === null ? "transition-[height] duration-300 ease-out" : ""
      }`}
      style={{ height: `${height}dvh` }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={`Resize panel (currently ${snap})`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSnapChange(ORDER[(ORDER.indexOf(snap) + 1) % ORDER.length]);
          }
        }}
        className="flex shrink-0 touch-none justify-center py-2.5"
      >
        <span className="h-1.5 w-10 rounded-full bg-slate-300" />
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </section>
  );
}
