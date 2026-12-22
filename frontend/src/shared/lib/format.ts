export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${m.toString().padStart(2, "0")} min` : `${m} min`;
}

export function formatMiles(mi: number): string {
  return `${mi.toLocaleString(undefined, { maximumFractionDigits: mi < 10 ? 1 : 0 })} mi`;
}

const timeFmt = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
});

const zoneFmt = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" });

/** "Wed 2:30 PM" in the viewer's local time zone. */
export function formatTime(iso: string | Date): string {
  return timeFmt.format(typeof iso === "string" ? new Date(iso) : iso);
}

/** Abbreviation of the viewer's time zone, e.g. "MST". */
export function localZone(): string {
  return zoneFmt.formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? "";
}

export function formatLb(lb: number): string {
  return `${lb.toLocaleString()} lb`;
}

/** Value for an <input type="datetime-local"> from a Date, in local time. */
export function toDateTimeLocal(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}
