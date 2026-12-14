import { create } from "zustand";

export interface LogEntry {
  id: number;
  ts: number;
  level: "info" | "warn" | "error";
  message: string;
}

interface LogState {
  entries: LogEntry[];
  push(level: LogEntry["level"], message: string): void;
  clear(): void;
}

let seq = 0;

export const useLog = create<LogState>((set) => ({
  entries: [],
  push: (level, message) =>
    set((s) => ({ entries: [...s.entries.slice(-199), { id: ++seq, ts: Date.now(), level, message }] })),
  clear: () => set({ entries: [] }),
}));

export const log = {
  info: (m: string) => useLog.getState().push("info", m),
  warn: (m: string) => useLog.getState().push("warn", m),
  error: (m: string) => useLog.getState().push("error", m),
};

export interface StreamInfo {
  symbol: string;
  timeframe: string;
  state: "connecting" | "live" | "reconnecting" | "error" | "off";
  message: string;
}

interface StreamStore {
  streams: Record<string, StreamInfo>;
  set(paneId: string, info: StreamInfo): void;
  remove(paneId: string): void;
}

export const useStreams = create<StreamStore>((set) => ({
  streams: {},
  set: (paneId, info) => set((s) => ({ streams: { ...s.streams, [paneId]: info } })),
  remove: (paneId) =>
    set((s) => {
      const { [paneId]: _gone, ...rest } = s.streams;
      return { streams: rest };
    }),
}));
