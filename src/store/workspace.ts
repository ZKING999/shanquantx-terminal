import { create } from "zustand";
import { api } from "../api/client";
import type { TimeZoneMode } from "../chart/time";
import { CHART_TYPES, TIMEFRAMES, type ChartType, type TimeframeId } from "../chart/types";

export type LayoutId = "1" | "2h" | "2v" | "4";

export const LAYOUTS: { id: LayoutId; label: string; panes: number }[] = [
  { id: "1", label: "Single chart", panes: 1 },
  { id: "2h", label: "Two charts side by side", panes: 2 },
  { id: "2v", label: "Two charts stacked", panes: 2 },
  { id: "4", label: "Four charts", panes: 4 },
];

export interface PaneState {
  id: string;
  symbol: string;
  timeframe: TimeframeId;
  chartType: ChartType;
  volume: boolean;
  logScale: boolean;
  magnet: boolean;
  renkoBrick: number | null; // null = auto
}

export interface WorkspaceData {
  version: 1;
  provider: string;
  layout: LayoutId;
  activePaneId: string;
  panes: PaneState[];
  tz: TimeZoneMode;
  bottomOpen: boolean;
}

const DEFAULT_TFS: TimeframeId[] = ["M15", "H1", "H1", "H4"];

export function defaultWorkspace(provider: string, symbols: string[]): WorkspaceData {
  const pick = (i: number) => symbols[i % Math.max(symbols.length, 1)] ?? "";
  return {
    version: 1,
    provider,
    layout: "1",
    activePaneId: "pane-1",
    panes: [0, 1, 2, 3].map((i) => ({
      id: `pane-${i + 1}`,
      symbol: pick(i),
      timeframe: DEFAULT_TFS[i],
      chartType: "candles",
      volume: true,
      logScale: false,
      magnet: false,
      renkoBrick: null,
    })),
    tz: "UTC",
    bottomOpen: true,
  };
}

/** Never trust persisted data: rebuild a valid workspace from whatever was stored. */
export function sanitizeWorkspace(raw: unknown, fallback: WorkspaceData): WorkspaceData {
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Partial<WorkspaceData>;
  const tfIds = TIMEFRAMES.map((t) => t.id);
  const typeIds = CHART_TYPES.map((t) => t.id);
  const panes = fallback.panes.map((def, i) => {
    const p = (Array.isArray(r.panes) ? r.panes[i] : undefined) as Partial<PaneState> | undefined;
    if (!p) return def;
    return {
      id: def.id,
      symbol: typeof p.symbol === "string" && p.symbol ? p.symbol : def.symbol,
      timeframe: tfIds.includes(p.timeframe as TimeframeId) ? (p.timeframe as TimeframeId) : def.timeframe,
      chartType: typeIds.includes(p.chartType as ChartType) ? (p.chartType as ChartType) : def.chartType,
      volume: typeof p.volume === "boolean" ? p.volume : def.volume,
      logScale: typeof p.logScale === "boolean" ? p.logScale : def.logScale,
      magnet: typeof p.magnet === "boolean" ? p.magnet : def.magnet,
      renkoBrick: typeof p.renkoBrick === "number" && p.renkoBrick > 0 ? p.renkoBrick : null,
    };
  });
  const layout = LAYOUTS.some((l) => l.id === r.layout) ? (r.layout as LayoutId) : fallback.layout;
  return {
    version: 1,
    provider: typeof r.provider === "string" && r.provider ? r.provider : fallback.provider,
    layout,
    activePaneId: panes.some((p) => p.id === r.activePaneId) ? (r.activePaneId as string) : fallback.activePaneId,
    panes,
    tz: r.tz === "local" ? "local" : "UTC",
    bottomOpen: typeof r.bottomOpen === "boolean" ? r.bottomOpen : true,
  };
}

interface WorkspaceStore extends WorkspaceData {
  loaded: boolean;
  hydrate(data: WorkspaceData): void;
  setLayout(layout: LayoutId): void;
  setActive(id: string): void;
  patchPane(id: string, patch: Partial<PaneState>): void;
  patchActive(patch: Partial<PaneState>): void;
  setTz(tz: TimeZoneMode): void;
  toggleBottom(): void;
  setProvider(provider: string, available: string[]): void;
}

export const useWorkspace = create<WorkspaceStore>((set, get) => ({
  ...defaultWorkspace("demo", ["XAUUSD", "EURUSD", "GBPUSD", "USDJPY"]),
  loaded: false,
  hydrate: (data) => set({ ...data, loaded: true }),
  setLayout: (layout) => set({ layout }),
  setActive: (activePaneId) => set({ activePaneId }),
  patchPane: (id, patch) => set((s) => ({ panes: s.panes.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
  patchActive: (patch) => get().patchPane(get().activePaneId, patch),
  setTz: (tz) => set({ tz }),
  toggleBottom: () => set((s) => ({ bottomOpen: !s.bottomOpen })),
  setProvider: (provider, available) =>
    set((s) => ({
      provider,
      panes: s.panes.map((p, i) =>
        available.includes(p.symbol) ? p : { ...p, symbol: available[i % available.length] ?? p.symbol, renkoBrick: null },
      ),
    })),
}));

export const visiblePanes = (s: Pick<WorkspaceData, "layout" | "panes">): PaneState[] =>
  s.panes.slice(0, LAYOUTS.find((l) => l.id === s.layout)!.panes);

export const activePane = (s: Pick<WorkspaceData, "panes" | "activePaneId">): PaneState =>
  s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0];

/** Debounced save of the workspace to the backend (SQLite). Returns an unsubscribe function. */
export function startWorkspacePersistence(onError: (message: string) => void): () => void {
  let timer: number | undefined;
  const unsub = useWorkspace.subscribe((s, prev) => {
    if (!s.loaded) return;
    const changed =
      s.provider !== prev.provider ||
      s.layout !== prev.layout ||
      s.activePaneId !== prev.activePaneId ||
      s.panes !== prev.panes ||
      s.tz !== prev.tz ||
      s.bottomOpen !== prev.bottomOpen;
    if (!changed) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const { provider, layout, activePaneId, panes, tz, bottomOpen } = useWorkspace.getState();
      const data: WorkspaceData = { version: 1, provider, layout, activePaneId, panes, tz, bottomOpen };
      api.putWorkspace(data).catch((e: Error) => onError(`Could not save workspace: ${e.message}`));
    }, 600);
  });
  return () => {
    window.clearTimeout(timer);
    unsub();
  };
}
