import { getController } from "./chart/registry";
import { log } from "./store/log";
import { useMarket } from "./store/market";
import { useReplay } from "./store/replay";
import { useWorkspace } from "./store/workspace";

export function setSymbol(symbol: string, paneId?: string): void {
  const ws = useWorkspace.getState();
  ws.patchPane(paneId ?? ws.activePaneId, { symbol, renkoBrick: null });
}

export async function switchProvider(id: string): Promise<void> {
  const market = useMarket.getState();
  try {
    const list = await market.loadSymbols(id);
    await market.loadWatchlist(id);
    market.clearQuotes();
    useWorkspace.getState().setProvider(id, list.map((s) => s.symbol));
    log.info(`Data source changed to ${market.providers.find((p) => p.id === id)?.name ?? id}`);
  } catch (e) {
    log.error(`Could not switch data source: ${(e as Error).message}`);
  }
}

export function exitReplay(paneId: string): void {
  const c = getController(paneId);
  c?.setPickMode(false);
  c?.exitReplay();
  useReplay.getState().exit(paneId);
}

export function toggleReplay(paneId: string): void {
  const phase = useReplay.getState().panes[paneId]?.phase ?? "off";
  if (phase === "off") useReplay.getState().patch(paneId, { phase: "picking" });
  else exitReplay(paneId);
}
