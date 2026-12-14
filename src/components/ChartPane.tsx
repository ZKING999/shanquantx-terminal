import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { stream, type StreamState } from "../api/stream";
import { ChartController, type LegendData } from "../chart/ChartController";
import { registerController, unregisterController } from "../chart/registry";
import { tfSeconds } from "../chart/types";
import { exitReplay } from "../actions";
import { log, useStreams } from "../store/log";
import { useMarket } from "../store/market";
import { replayOf, useReplay, type ReplayUi } from "../store/replay";
import { useWorkspace, type PaneState } from "../store/workspace";
import { ReplayBar } from "./ReplayBar";

const nf = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

const STREAM_LABEL: Record<StreamState | "off", string> = {
  off: "Offline",
  connecting: "Connecting",
  live: "Live",
  reconnecting: "Reconnecting",
  error: "Stream error",
};

function Legend({ l, digits }: { l: LegendData; digits: number }) {
  const diff = l.prevClose === null ? null : l.close - l.prevClose;
  const dir = diff === null ? "" : diff >= 0 ? "up" : "down";
  const f = (n: number) => n.toFixed(digits);
  return (
    <div className="legend num">
      {l.ohlc ? (
        <>
          <span>O <b className={dir}>{f(l.open)}</b></span>
          <span>H <b className={dir}>{f(l.high)}</b></span>
          <span>L <b className={dir}>{f(l.low)}</b></span>
          <span>C <b className={dir}>{f(l.close)}</b></span>
        </>
      ) : (
        <span>Close <b className={dir}>{f(l.close)}</b></span>
      )}
      {diff !== null && l.prevClose ? (
        <b className={dir}>
          {diff >= 0 ? "+" : ""}
          {f(diff)} ({diff >= 0 ? "+" : ""}
          {((diff / l.prevClose) * 100).toFixed(2)}%)
        </b>
      ) : null}
      {l.volume !== null && <span>Vol <b>{nf.format(l.volume)}</b></span>}
    </div>
  );
}

export function ChartPane({ pane, multi }: { pane: PaneState; multi: boolean }) {
  const provider = useWorkspace((s) => s.provider);
  const tz = useWorkspace((s) => s.tz);
  const active = useWorkspace((s) => s.activePaneId === pane.id);
  const setActive = useWorkspace((s) => s.setActive);
  const providerInfo = useMarket((s) => s.providers.find((p) => p.id === provider));
  const digits = useMarket((s) => s.symbols[provider]?.find((x) => x.symbol === pane.symbol)?.digits) ?? 2;
  const replay = useReplay((s) => replayOf(s.panes, pane.id));
  const setStream = useStreams((s) => s.set);
  const removeStream = useStreams((s) => s.remove);

  const host = useRef<HTMLDivElement>(null);
  const ctl = useRef<ChartController | null>(null);
  const [legend, setLegend] = useState<LegendData | null>(null);
  const [load, setLoad] = useState<{ state: "loading" | "ready" | "error"; message: string }>({ state: "loading", message: "" });
  const [live, setLive] = useState<{ state: StreamState | "off"; message: string }>({ state: "off", message: "" });
  const [reload, setReload] = useState(0);

  const hasMore = useRef(true);
  const loadingOlder = useRef(false);
  const key = `${provider}|${pane.symbol}|${pane.timeframe}`;
  const keyRef = useRef(key);
  keyRef.current = key;
  const stateRef = useRef({ provider, symbol: pane.symbol, timeframe: pane.timeframe, ready: false });
  stateRef.current = { provider, symbol: pane.symbol, timeframe: pane.timeframe, ready: load.state === "ready" };

  const patchReplay = useCallback((p: Partial<ReplayUi>) => useReplay.getState().patch(pane.id, p), [pane.id]);

  // Handlers read the latest state through refs because the controller is created once.
  const loadOlder = useRef<() => void>(() => undefined);
  loadOlder.current = async () => {
    const c = ctl.current;
    const s = stateRef.current;
    if (!c || !s.ready || loadingOlder.current || !hasMore.current) return;
    const first = c.firstTime();
    if (first === null) return;
    const startKey = keyRef.current;
    loadingOlder.current = true;
    try {
      const res = await api.candles({ provider: s.provider, symbol: s.symbol, timeframe: s.timeframe, limit: 1000, before: first });
      if (keyRef.current !== startKey) return;
      c.prepend(res.candles);
      hasMore.current = res.has_more && res.candles.length > 0;
    } catch (e) {
      log.warn(`${s.symbol} ${s.timeframe}: could not load older history (${(e as Error).message})`);
      hasMore.current = false;
      window.setTimeout(() => (hasMore.current = true), 8000);
    } finally {
      loadingOlder.current = false;
    }
  };

  const onPick = useRef<(t: number) => void>(() => undefined);
  onPick.current = (time) => {
    const pos = ctl.current?.startReplay(time);
    if (pos) patchReplay({ phase: "paused", index: pos.index, total: pos.total, time: pos.time });
  };

  // 1) create / destroy the chart
  useEffect(() => {
    const c = new ChartController(
      host.current!,
      { onLegend: setLegend, onNeedOlder: () => loadOlder.current(), onPick: (t) => onPick.current(t) },
      {
        type: pane.chartType,
        digits,
        volume: pane.volume,
        logScale: pane.logScale,
        magnet: pane.magnet,
        renkoBrick: pane.renkoBrick,
        tz,
        tfSeconds: tfSeconds(pane.timeframe),
      },
    );
    ctl.current = c;
    registerController(pane.id, c);
    return () => {
      unregisterController(pane.id, c);
      c.destroy();
      ctl.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- created once per pane
  }, [pane.id]);

  // 2) push option changes into the chart
  useEffect(() => {
    ctl.current?.configure({
      type: pane.chartType,
      digits,
      volume: pane.volume,
      logScale: pane.logScale,
      magnet: pane.magnet,
      renkoBrick: pane.renkoBrick,
      tz,
      tfSeconds: tfSeconds(pane.timeframe),
    });
  }, [pane.chartType, digits, pane.volume, pane.logScale, pane.magnet, pane.renkoBrick, tz, pane.timeframe]);

  // 3) history
  useEffect(() => {
    const ac = new AbortController();
    hasMore.current = true;
    loadingOlder.current = false;
    exitReplay(pane.id);
    ctl.current?.setCandles([]);
    setLoad({ state: "loading", message: "" });
    api
      .candles({ provider, symbol: pane.symbol, timeframe: pane.timeframe, limit: 1000 }, ac.signal)
      .then((res) => {
        if (res.candles.length === 0) {
          setLoad({ state: "error", message: "The data source returned no candles for this symbol and timeframe." });
          return;
        }
        ctl.current?.setCandles(res.candles);
        hasMore.current = res.has_more;
        setLoad({ state: "ready", message: "" });
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setLoad({ state: "error", message: e.message });
        log.error(`${pane.symbol} ${pane.timeframe}: ${e.message}`);
      });
    return () => ac.abort();
  }, [provider, pane.symbol, pane.timeframe, pane.id, reload]);

  // 4) live stream
  useEffect(() => {
    const report = (state: StreamState | "off", message: string) => {
      setLive({ state, message });
      setStream(pane.id, { symbol: pane.symbol, timeframe: pane.timeframe, state, message });
    };
    report("connecting", "");
    const off = stream.subscribe(pane.id, {
      provider,
      symbol: pane.symbol,
      timeframe: pane.timeframe,
      onCandle: (c) => ctl.current?.applyLive(c),
      onStatus: (state, message) => {
        report(state, message);
        if (state === "reconnecting" || state === "error") log.warn(`${pane.symbol} ${pane.timeframe} stream ${state}: ${message}`);
        else if (state === "live") log.info(`${pane.symbol} ${pane.timeframe} stream live`);
      },
    });
    return () => {
      off();
      removeStream(pane.id);
    };
  }, [provider, pane.symbol, pane.timeframe, pane.id, setStream, removeStream]);

  // 5) replay: pick mode, playback timer, keyboard
  useEffect(() => {
    ctl.current?.setPickMode(replay.phase === "picking");
  }, [replay.phase]);

  useEffect(() => {
    if (replay.phase !== "playing") return;
    const id = window.setInterval(() => {
      const pos = ctl.current?.replayStep(1);
      if (!pos) return;
      patchReplay({ index: pos.index, time: pos.time, total: pos.total, ...(pos.atEnd ? { phase: "paused" as const } : {}) });
    }, Math.max(16, 1000 / replay.speed));
    return () => window.clearInterval(id);
  }, [replay.phase, replay.speed, patchReplay]);

  const step = (delta: number) => {
    const pos = ctl.current?.replayStep(delta);
    if (pos) patchReplay({ phase: "paused", index: pos.index, time: pos.time, total: pos.total });
  };
  const toggle = () => {
    if (replay.phase === "playing") patchReplay({ phase: "paused" });
    else if (replay.phase === "paused") {
      const pos = ctl.current?.replayStep(0);
      if (pos && !pos.atEnd) patchReplay({ phase: "playing" });
    }
  };
  const seek = (i: number) => {
    const pos = ctl.current?.replaySeek(i);
    if (pos) patchReplay({ index: pos.index, time: pos.time, total: pos.total, phase: "paused" });
  };

  const stepRef = useRef({ step, toggle });
  stepRef.current = { step, toggle };
  useEffect(() => {
    if (!active || replay.phase === "off") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName) && e.key !== "Escape") return;
      if (e.key === "Escape") exitReplay(pane.id);
      else if (replay.phase === "picking") return;
      else if (e.key === "ArrowRight") stepRef.current.step(1);
      else if (e.key === "ArrowLeft") stepRef.current.step(-1);
      else if (e.key === " ") {
        e.preventDefault();
        stepRef.current.toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, replay.phase, pane.id]);

  const typeLabel = pane.chartType === "heikin" ? "Heikin Ashi" : pane.chartType === "renko" ? "Renko" : "";

  return (
    <section className={`pane${active ? " active" : ""}${multi ? " multi" : ""}`} onMouseDown={() => setActive(pane.id)} aria-label={`${pane.symbol} ${pane.timeframe} chart`}>
      <div className="pane-head">
        <div className="pane-title">
          <b>{pane.symbol}</b>
          <span>{pane.timeframe}</span>
          {typeLabel && <span>{typeLabel}</span>}
          {providerInfo?.is_simulated && <span className="chip warn" title="Prices come from the built-in simulator, not a real market">Simulated</span>}
        </div>
        {legend && <Legend l={legend} digits={digits} />}
        <div className={`stream-badge ${live.state}`} title={live.message || STREAM_LABEL[live.state]}>
          <i />
          {STREAM_LABEL[live.state]}
        </div>
      </div>
      <div className="chart-host" ref={host} />
      {load.state === "loading" && (
        <div className="overlay" role="status">
          <div className="spinner" />
          <span>Loading {pane.symbol} {pane.timeframe}</span>
        </div>
      )}
      {load.state === "error" && (
        <div className="overlay" role="alert">
          <b>Could not load {pane.symbol} {pane.timeframe}</b>
          <span className="overlay-msg">{load.message}</span>
          {!providerInfo?.is_simulated && <span className="overlay-msg">Check your internet connection, or switch the data source (top right) to the Demo feed.</span>}
          <button className="btn" onClick={() => setReload((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
      <ReplayBar
        ui={replay}
        tz={tz}
        onStep={step}
        onToggle={toggle}
        onSpeed={(speed) => patchReplay({ speed })}
        onSeek={seek}
        onExit={() => exitReplay(pane.id)}
      />
    </section>
  );
}
