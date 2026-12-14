export type { Candle } from "../chart/types";

export interface SymbolInfo {
  symbol: string;
  description: string;
  category: string;
  digits: number;
}

export interface Quote {
  symbol: string;
  bid: number;
  ask: number;
  last: number;
  change_pct: number;
  high: number;
  low: number;
  time: number;
}

export interface ProviderInfo {
  id: string;
  name: string;
  description: string;
  is_simulated: boolean;
}

export interface CandlesResponse {
  provider: string;
  symbol: string;
  timeframe: string;
  candles: import("../chart/types").Candle[];
  has_more: boolean;
}
