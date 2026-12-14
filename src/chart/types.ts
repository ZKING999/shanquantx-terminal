export interface Candle {
  time: number; // bar open, unix seconds UTC
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type ChartType = "candles" | "heikin" | "bars" | "line" | "area" | "renko";

export const CHART_TYPES: { id: ChartType; label: string }[] = [
  { id: "candles", label: "Candlesticks" },
  { id: "heikin", label: "Heikin Ashi" },
  { id: "bars", label: "Bars" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
  { id: "renko", label: "Renko" },
];

export type TimeframeId = "M1" | "M5" | "M15" | "M30" | "H1" | "H4" | "D1" | "W1";

export const TIMEFRAMES: { id: TimeframeId; seconds: number }[] = [
  { id: "M1", seconds: 60 },
  { id: "M5", seconds: 300 },
  { id: "M15", seconds: 900 },
  { id: "M30", seconds: 1800 },
  { id: "H1", seconds: 3600 },
  { id: "H4", seconds: 14400 },
  { id: "D1", seconds: 86400 },
  { id: "W1", seconds: 604800 },
];

export const tfSeconds = (id: TimeframeId): number => TIMEFRAMES.find((t) => t.id === id)!.seconds;

export interface OhlcPoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}
export interface LinePoint {
  time: number;
  value: number;
}
