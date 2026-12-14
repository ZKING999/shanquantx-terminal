import type { CandlesResponse, ProviderInfo, Quote, SymbolInfo } from "./types";

const cfg = window.sqx ?? {
  apiBase: import.meta.env.VITE_SQX_API ?? "http://127.0.0.1:8765",
  token: import.meta.env.VITE_SQX_TOKEN ?? "",
  platform: "web",
  version: "dev",
};

export const appInfo = { platform: cfg.platform, version: cfg.version, inElectron: !!window.sqx };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Params = Record<string, string | number | undefined | null>;

async function request<T>(path: string, init: RequestInit & { params?: Params } = {}): Promise<T> {
  const url = new URL(cfg.apiBase + path);
  for (const [k, v] of Object.entries(init.params ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { "Content-Type": "application/json", "X-SQX-Token": cfg.token, ...(init.headers ?? {}) },
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "Cannot reach the SQX data service. Is the backend running?");
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* keep statusText */
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => request<{ status: string; version: string; default_provider: string }>("/api/health"),
  providers: () => request<ProviderInfo[]>("/api/providers"),
  symbols: (provider: string) => request<SymbolInfo[]>("/api/symbols", { params: { provider } }),
  candles: (
    q: { provider: string; symbol: string; timeframe: string; limit?: number; before?: number | null },
    signal?: AbortSignal,
  ) => request<CandlesResponse>("/api/candles", { params: { limit: 1000, ...q }, signal }),
  quotes: (provider: string, symbols: string[], signal?: AbortSignal) =>
    request<Quote[]>("/api/quotes", { params: { provider, symbols: symbols.join(",") }, signal }),
  getWorkspace: () => request<{ data: unknown | null }>("/api/workspace"),
  putWorkspace: (data: unknown) => request<{ ok: boolean }>("/api/workspace", { method: "PUT", body: JSON.stringify({ data }) }),
  getWatchlist: (provider: string) => request<{ symbols: string[] }>("/api/watchlist", { params: { provider } }),
  putWatchlist: (provider: string, symbols: string[]) =>
    request<{ symbols: string[] }>("/api/watchlist", { method: "PUT", params: { provider }, body: JSON.stringify({ symbols }) }),
};

export const wsUrl = (): string => {
  const u = new URL(cfg.apiBase);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  u.pathname = "/ws";
  u.search = cfg.token ? `?token=${encodeURIComponent(cfg.token)}` : "";
  return u.toString();
};

export const savePng = async (dataUrl: string, name: string): Promise<string | null> => {
  if (window.sqx) return window.sqx.savePng(dataUrl, name);
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = name;
  a.click();
  return name;
};
