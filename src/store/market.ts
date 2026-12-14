import { create } from "zustand";
import { api } from "../api/client";
import type { ProviderInfo, Quote, SymbolInfo } from "../api/types";

interface MarketStore {
  providers: ProviderInfo[];
  symbols: Record<string, SymbolInfo[]>;
  watchlists: Record<string, string[]>;
  quotes: Record<string, Quote>; // active provider only
  backend: "connecting" | "ok" | "down";
  backendError: string | null;
  setBackend(state: MarketStore["backend"], error?: string | null): void;
  loadProviders(): Promise<ProviderInfo[]>;
  loadSymbols(provider: string): Promise<SymbolInfo[]>;
  loadWatchlist(provider: string): Promise<string[]>;
  setWatchlist(provider: string, symbols: string[]): Promise<void>;
  setQuotes(quotes: Quote[]): void;
  clearQuotes(): void;
}

export const useMarket = create<MarketStore>((set, get) => ({
  providers: [],
  symbols: {},
  watchlists: {},
  quotes: {},
  backend: "connecting",
  backendError: null,
  setBackend: (backend, error = null) => set({ backend, backendError: error }),
  loadProviders: async () => {
    const providers = await api.providers();
    set({ providers });
    return providers;
  },
  loadSymbols: async (provider) => {
    const list = await api.symbols(provider);
    set((s) => ({ symbols: { ...s.symbols, [provider]: list } }));
    return list;
  },
  loadWatchlist: async (provider) => {
    const { symbols } = await api.getWatchlist(provider);
    set((s) => ({ watchlists: { ...s.watchlists, [provider]: symbols } }));
    return symbols;
  },
  setWatchlist: async (provider, symbols) => {
    const before = get().watchlists[provider] ?? [];
    set((s) => ({ watchlists: { ...s.watchlists, [provider]: symbols } }));
    try {
      await api.putWatchlist(provider, symbols);
    } catch (e) {
      set((s) => ({ watchlists: { ...s.watchlists, [provider]: before } }));
      throw e;
    }
  },
  setQuotes: (quotes) => set((s) => ({ quotes: { ...s.quotes, ...Object.fromEntries(quotes.map((q) => [q.symbol, q])) } })),
  clearQuotes: () => set({ quotes: {} }),
}));
