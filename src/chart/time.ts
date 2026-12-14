import type { Time } from "lightweight-charts";

export type TimeZoneMode = "UTC" | "local";

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: TimeZoneMode, key: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const k = `${tz}|${key}`;
  let f = cache.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { ...opts, hour12: false, timeZone: tz === "UTC" ? "UTC" : undefined });
    cache.set(k, f);
  }
  return f;
}

const toDate = (t: Time) => new Date((t as number) * 1000);

/** Axis tick labels. `type` is Lightweight Charts' TickMarkType: 0 year, 1 month, 2 day, 3 time, 4 time+seconds. */
export const tickFormatter = (tz: TimeZoneMode) => (time: Time, type: number): string => {
  const d = toDate(time);
  switch (type) {
    case 0:
      return fmt(tz, "y", { year: "numeric" }).format(d);
    case 1:
      return fmt(tz, "m", { month: "short" }).format(d);
    case 2:
      return fmt(tz, "d", { day: "numeric" }).format(d);
    case 3:
      return fmt(tz, "t", { hour: "2-digit", minute: "2-digit" }).format(d);
    default:
      return fmt(tz, "ts", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(d);
  }
};

export const crosshairFormatter = (tz: TimeZoneMode, withTime: boolean) => (time: Time): string => {
  const d = toDate(time);
  return withTime
    ? fmt(tz, "dt", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d)
    : fmt(tz, "d2", { day: "2-digit", month: "short", year: "numeric" }).format(d);
};

export const formatDateTime = (unix: number, tz: TimeZoneMode): string =>
  fmt(tz, "full", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(
    new Date(unix * 1000),
  );
