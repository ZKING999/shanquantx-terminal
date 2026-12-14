import type { Candle, LinePoint, OhlcPoint } from "./types";

export const toOhlc = (c: Candle): OhlcPoint => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close });

export const toLine = (c: Candle): LinePoint => ({ time: c.time, value: c.close });

/** Heikin Ashi: haOpen[i] = (haOpen[i-1] + haClose[i-1]) / 2, haClose = mean(OHLC). */
export function heikinAshi(candles: Candle[]): OhlcPoint[] {
  const out: OhlcPoint[] = [];
  let prevOpen = 0;
  let prevClose = 0;
  candles.forEach((c, i) => {
    const close = (c.open + c.high + c.low + c.close) / 4;
    const open = i === 0 ? (c.open + c.close) / 2 : (prevOpen + prevClose) / 2;
    out.push({
      time: c.time,
      open,
      high: Math.max(c.high, open, close),
      low: Math.min(c.low, open, close),
      close,
    });
    prevOpen = open;
    prevClose = close;
  });
  return out;
}

/** Wilder ATR on raw candles. Returns undefined when there is not enough data. */
export function atr(candles: Candle[], period = 14): number | undefined {
  if (candles.length <= period) return undefined;
  const tr = (i: number) => {
    const c = candles[i];
    const pc = candles[i - 1].close;
    return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
  };
  let value = 0;
  for (let i = 1; i <= period; i++) value += tr(i);
  value /= period;
  for (let i = period + 1; i < candles.length; i++) value = (value * (period - 1) + tr(i)) / period;
  return value;
}

const roundSig = (x: number, sig: number): number => {
  if (x <= 0 || !Number.isFinite(x)) return x;
  const p = Math.pow(10, sig - 1 - Math.floor(Math.log10(x)));
  return Math.round(x * p) / p;
}

/** Brick size used when the user leaves the brick on "Auto": ATR(14) rounded to 2 significant digits. */
export function autoBrickSize(candles: Candle[]): number {
  const a = atr(candles, 14);
  if (a && a > 0) return roundSig(a, 2);
  if (candles.length === 0) return 1;
  const hi = Math.max(...candles.map((c) => c.high));
  const lo = Math.min(...candles.map((c) => c.low));
  return Math.max(roundSig((hi - lo) / 50, 2), Number.EPSILON);
}

/**
 * Classic close-based Renko.
 *  - a new brick forms each time the close moves one full brick beyond the last brick's close;
 *  - a reversal needs TWO bricks of movement (it opens at the previous brick's open).
 * Bricks are computed on an integer grid (anchor + n * size) so no floating point drift builds up.
 * Brick times reuse the source candle time; when one candle yields several bricks the times are
 * nudged +1 second so they stay strictly increasing (Lightweight Charts requires unique times and
 * spaces bars by index, so the nudge is invisible).
 */
export function renko(candles: Candle[], size: number): OhlcPoint[] {
  if (!(size > 0) || candles.length === 0) return [];
  const anchor = Math.round(candles[0].close / size) * size;
  const eps = size * 1e-9;
  const bricks: OhlcPoint[] = [];
  let n = 0; // grid index of the last brick's close
  let dir = 0; // 1 up, -1 down, 0 none yet
  let lastTime = -Infinity;

  const push = (time: number, fromN: number, toN: number) => {
    const open = anchor + fromN * size;
    const close = anchor + toN * size;
    const t = time > lastTime ? time : lastTime + 1;
    lastTime = t;
    bricks.push({ time: t, open, close, high: Math.max(open, close), low: Math.min(open, close) });
  };

  for (const c of candles) {
    let moved = true;
    while (moved) {
      moved = false;
      const level = anchor + n * size;
      if (dir >= 0 && c.close >= level + size - eps) {
        push(c.time, n, n + 1);
        n += 1;
        dir = 1;
        moved = true;
      } else if (dir <= 0 && c.close <= level - size + eps) {
        push(c.time, n, n - 1);
        n -= 1;
        dir = -1;
        moved = true;
      } else if (dir === 1 && c.close <= level - 2 * size + eps) {
        push(c.time, n - 1, n - 2);
        n -= 2;
        dir = -1;
        moved = true;
      } else if (dir === -1 && c.close >= level + 2 * size - eps) {
        push(c.time, n + 1, n + 2);
        n += 2;
        dir = 1;
        moved = true;
      }
    }
  }
  return bricks;
}

/** Index of the last candle whose time <= t (or -1). Candles must be ascending. */
export function indexAtOrBefore(times: { time: number }[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid].time <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
