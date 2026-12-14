import { create } from "zustand";

export type ReplayPhase = "off" | "picking" | "paused" | "playing";

export interface ReplayUi {
  phase: ReplayPhase;
  speed: number; // bars per second
  index: number;
  total: number;
  time: number;
}

const OFF: ReplayUi = { phase: "off", speed: 5, index: 0, total: 0, time: 0 };

interface ReplayStore {
  panes: Record<string, ReplayUi>;
  patch(id: string, p: Partial<ReplayUi>): void;
  exit(id: string): void;
}

export const useReplay = create<ReplayStore>((set) => ({
  panes: {},
  patch: (id, p) => set((s) => ({ panes: { ...s.panes, [id]: { ...(s.panes[id] ?? OFF), ...p } } })),
  exit: (id) => set((s) => ({ panes: { ...s.panes, [id]: { ...(s.panes[id] ?? OFF), phase: "off" } } })),
}));

export const replayOf = (panes: Record<string, ReplayUi>, id: string): ReplayUi => panes[id] ?? OFF;
