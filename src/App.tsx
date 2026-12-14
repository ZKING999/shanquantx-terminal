import { useEffect, useState } from "react";
import { api, ApiError } from "./api/client";
import { BottomPanel } from "./components/BottomPanel";
import { ChartGrid } from "./components/ChartGrid";
import { LeftToolbar } from "./components/LeftToolbar";
import { Logo } from "./components/Logo";
import { MarketInfo } from "./components/MarketInfo";
import { StatusBar } from "./components/StatusBar";
import { TopBar } from "./components/TopBar";
import { Watchlist } from "./components/Watchlist";
import { log } from "./store/log";
import { useMarket } from "./store/market";
import { defaultWorkspace, sanitizeWorkspace, startWorkspacePersistence, useWorkspace } from "./store/workspace";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitForBackend(): Promise<void> {
  let last: unknown;
  for (let i = 0; i < 40; i++) {
    try {
      await api.health();
      return;
    } catch (e) {
      last = e;
      await sleep(500);
    }
  }
  throw last instanceof Error ? last : new Error("The data service did not respond.");
}

function useBootstrap(attempt: number): void {
  useEffect(() => {
    let stopPersistence = () => undefined as void;
    let cancelled = false;
    (async () => {
      const market = useMarket.getState();
      market.setBackend("connecting");
      try {
        await waitForBackend();
        const providers = await market.loadProviders();
        const saved = await api.getWorkspace();
        const savedProvider = (saved.data as { provider?: string } | null)?.provider;
        const providerId = providers.some((p) => p.id === savedProvider) ? (savedProvider as string) : providers[0].id;
        const symbols = (await market.loadSymbols(providerId)).map((s) => s.symbol);
        await market.loadWatchlist(providerId);
        if (cancelled) return;
        const ws = useWorkspace.getState();
        ws.hydrate(sanitizeWorkspace(saved.data, defaultWorkspace(providerId, symbols)));
        ws.setProvider(providerId, symbols); // remaps any symbol this source does not offer
        market.setBackend("ok");
        stopPersistence = startWorkspacePersistence((m) => log.error(m));
        log.info("Workspace loaded");
      } catch (e) {
        if (!cancelled) market.setBackend("down", e instanceof ApiError || e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
      stopPersistence();
    };
  }, [attempt]);
}

function useQuotePolling(): void {
  const loaded = useWorkspace((s) => s.loaded);
  const provider = useWorkspace((s) => s.provider);
  const watch = useMarket((s) => s.watchlists[provider]);
  const known = useMarket((s) => s.symbols[provider]);
  const paneSymbols = useWorkspace((s) => s.panes.map((p) => p.symbol).join(","));

  useEffect(() => {
    if (!loaded || !known) return;
    const valid = new Set(known.map((s) => s.symbol));
    const wanted = [...new Set([...(watch ?? []), ...paneSymbols.split(",")])].filter((s) => valid.has(s));
    if (wanted.length === 0) return;
    const ac = new AbortController();
    let warned = false;
    const tick = async () => {
      try {
        useMarket.getState().setQuotes(await api.quotes(provider, wanted, ac.signal));
        warned = false;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        if (!warned) log.warn(`Quotes unavailable: ${(e as Error).message}`);
        warned = true;
      }
    };
    void tick();
    const id = window.setInterval(tick, 2000);
    return () => {
      ac.abort();
      window.clearInterval(id);
    };
  }, [loaded, provider, watch, known, paneSymbols]);
}

function Splash({ error, onRetry }: { error: string | null; onRetry(): void }) {
  return (
    <div className="splash" role="status">
      <Logo size={56} />
      <h1>SHANQUANTX TERMINAL</h1>
      {error ? (
        <>
          <p className="splash-error">{error}</p>
          <button className="btn" onClick={onRetry}>
            Try again
          </button>
        </>
      ) : (
        <>
          <div className="spinner" />
          <p>Starting data service</p>
        </>
      )}
    </div>
  );
}

export default function App() {
  const [attempt, setAttempt] = useState(0);
  const loaded = useWorkspace((s) => s.loaded);
  const backend = useMarket((s) => s.backend);
  const error = useMarket((s) => s.backendError);
  const bottomOpen = useWorkspace((s) => s.bottomOpen);
  useBootstrap(attempt);
  useQuotePolling();

  if (!loaded || backend === "down") return <Splash error={backend === "down" ? error : null} onRetry={() => setAttempt((n) => n + 1)} />;

  return (
    <div className="app">
      <TopBar />
      <div className="main">
        <LeftToolbar />
        <div className={`center${bottomOpen ? "" : " bottom-collapsed"}`}>
          <ChartGrid />
          <BottomPanel />
        </div>
        <aside className="right">
          <Watchlist />
          <MarketInfo />
        </aside>
      </div>
      <StatusBar />
    </div>
  );
}
