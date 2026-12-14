import { describe, expect, it } from "vitest";
import { atr, autoBrickSize, heikinAshi, indexAtOrBefore, renko } from "./transform";
import type { Candle } from "./types";

const c = (time: number, o: number, h: number, l: number, cl: number): Candle => ({ time, open: o, high: h, low: l, close: cl, volume: 1 });
const closes = (xs: number[]): Candle[] => xs.map((x, i) => c(1000 + i * 60, x, x + 0.1, x - 0.1, x));

describe("heikinAshi", () => {
  it("matches hand-computed values", () => {
    const ha = heikinAshi([c(1, 10, 12, 9, 11), c(2, 11, 13, 10, 12)]);
    expect(ha[0].close).toBeCloseTo((10 + 12 + 9 + 11) / 4);
    expect(ha[0].open).toBeCloseTo((10 + 11) / 2);
    expect(ha[1].open).toBeCloseTo((ha[0].open + ha[0].close) / 2);
    expect(ha[1].close).toBeCloseTo((11 + 13 + 10 + 12) / 4);
    for (const p of ha) {
      expect(p.high).toBeGreaterThanOrEqual(Math.max(p.open, p.close));
      expect(p.low).toBeLessThanOrEqual(Math.min(p.open, p.close));
    }
  });
  it("last value is stable when only the trailing 60 candles are used (live update shortcut)", () => {
    const src = Array.from({ length: 400 }, (_, i) => c(i, 100 + Math.sin(i / 7) * 5, 108, 92, 100 + Math.cos(i / 5) * 5));
    const full = heikinAshi(src).at(-1)!;
    const tail = heikinAshi(src.slice(-60)).at(-1)!;
    expect(tail.open).toBeCloseTo(full.open, 9);
    expect(tail.close).toBeCloseTo(full.close, 9);
  });
});

describe("renko", () => {
  it("builds up bricks and needs two bricks to reverse", () => {
    const b = renko(closes([100, 101, 102, 103.2, 101.9, 101.0, 100.9]), 1);
    // anchor 100: up bricks 100->101, 101->102, 102->103; 101.9 is not 2 bricks below 103 -> no reversal
    // 101.0 is exactly 2 bricks below 103 -> reversal brick opens at 102, closes at 101
    expect(b.map((x) => [x.open, x.close])).toEqual([
      [100, 101],
      [101, 102],
      [102, 103],
      [102, 101],
    ]);
  });
  it("emits several bricks for one big candle and keeps times strictly increasing", () => {
    const b = renko(closes([100, 105.5]), 1);
    expect(b).toHaveLength(5);
    const times = b.map((x) => x.time);
    expect(new Set(times).size).toBe(times.length);
    expect(times).toEqual([...times].sort((a, z) => a - z));
  });
  it("handles downtrends; 99.9 is not enough to reverse, 100.1 is", () => {
    const b = renko(closes([100, 98.9, 97.9, 99.9, 100.1]), 1);
    expect(b.map((x) => [x.open, x.close])).toEqual([
      [100, 99],
      [99, 98],
      [99, 100],
    ]);
  });
  it("does not drift on tiny brick sizes and ignores invalid input", () => {
    const b = renko(closes([1, 1.0003]), 0.0001);
    expect(b).toHaveLength(3);
    expect(renko([], 1)).toEqual([]);
    expect(renko(closes([1, 2]), 0)).toEqual([]);
  });
  it("every brick is a full brick tall", () => {
    const src = Array.from({ length: 300 }, (_, i) => c(i, 0, 0, 0, 50 + Math.sin(i / 9) * 8 + i * 0.02));
    for (const k of renko(src, 0.5)) expect(Math.abs(k.close - k.open)).toBeCloseTo(0.5, 9);
  });
});

describe("atr / autoBrickSize / indexAtOrBefore", () => {
  it("ATR of constant true range equals that range", () => {
    const src = Array.from({ length: 40 }, (_, i) => c(i, 10, 11, 9, 10));
    expect(atr(src, 14)).toBeCloseTo(2, 9);
    expect(autoBrickSize(src)).toBeCloseTo(2, 9);
    expect(atr(src.slice(0, 10), 14)).toBeUndefined();
  });
  it("binary search finds the last bar at or before a time", () => {
    const t = [{ time: 10 }, { time: 20 }, { time: 30 }];
    expect(indexAtOrBefore(t, 25)).toBe(1);
    expect(indexAtOrBefore(t, 30)).toBe(2);
    expect(indexAtOrBefore(t, 5)).toBe(-1);
    expect(indexAtOrBefore(t, 99)).toBe(2);
  });
});
