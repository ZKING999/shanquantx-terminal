import { useEffect, useState } from "react";
import { switchProvider, toggleReplay } from "../actions";
import { getController } from "../chart/registry";
import { CHART_TYPES, TIMEFRAMES, type ChartType } from "../chart/types";
import { useMarket } from "../store/market";
import { replayOf, useReplay } from "../store/replay";
import { activePane, LAYOUTS, useWorkspace } from "../store/workspace";
import { IconReplay, LayoutIcon } from "./Icons";
import { Logo } from "./Logo";
import { SymbolPicker } from "./SymbolPicker";

function BrickControl() {
  const pane = useWorkspace(activePane);
  const patchActive = useWorkspace((s) => s.patchActive);
  const [draft, setDraft] = useState("");
  const auto = pane.renkoBrick === null;
  const shown = pane.renkoBrick ?? getController(pane.id)?.effectiveBrick();
  useEffect(() => setDraft(shown === undefined ? "" : String(shown)), [shown, pane.id]);
  const commit = () => {
    const v = Number(draft);
    if (Number.isFinite(v) && v > 0) patchActive({ renkoBrick: v });
    else setDraft(shown === undefined ? "" : String(shown));
  };
  return (
    <div className="field" title="Renko brick size in price units. Auto uses ATR(14) of the loaded candles.">
      <label htmlFor="brick">Brick</label>
      <input id="brick" className="input narrow" inputMode="decimal" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
      <button className={`btn small${auto ? " on" : ""}`} aria-pressed={auto} onClick={() => patchActive({ renkoBrick: null })}>
        Auto
      </button>
    </div>
  );
}

export function TopBar() {
  const pane = useWorkspace(activePane);
  const layout = useWorkspace((s) => s.layout);
  const provider = useWorkspace((s) => s.provider);
  const providers = useMarket((s) => s.providers);
  const patchActive = useWorkspace((s) => s.patchActive);
  const setLayout = useWorkspace((s) => s.setLayout);
  const replayPhase = useReplay((s) => replayOf(s.panes, pane.id).phase);

  return (
    <header className="topbar">
      <div className="brand" title="SHANQUANTX TERMINAL - Professional Trading Workstation">
        <Logo />
        <div className="brand-text">
          <span className="brand-name">SHANQUANTX</span>
          <span className="brand-sub">TERMINAL</span>
        </div>
      </div>
      <div className="vsep" />
      <SymbolPicker />
      <div className="vsep" />
      <div className="segmented" role="group" aria-label="Timeframe">
        {TIMEFRAMES.map((t) => (
          <button key={t.id} className={`seg${pane.timeframe === t.id ? " on" : ""}`} aria-pressed={pane.timeframe === t.id} onClick={() => patchActive({ timeframe: t.id })}>
            {t.id}
          </button>
        ))}
      </div>
      <div className="vsep" />
      <select className="select" aria-label="Chart type" value={pane.chartType} onChange={(e) => patchActive({ chartType: e.target.value as ChartType })}>
        {CHART_TYPES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
      {pane.chartType === "renko" && <BrickControl />}
      <div className="vsep" />
      <button className={`btn${replayPhase !== "off" ? " on" : ""}`} aria-pressed={replayPhase !== "off"} onClick={() => toggleReplay(pane.id)} title="Replay history bar by bar from a point you choose">
        <IconReplay />
        <span>Replay</span>
      </button>
      <div className="spacer" />
      <div className="segmented icons" role="group" aria-label="Chart layout">
        {LAYOUTS.map((l) => (
          <button key={l.id} className={`seg${layout === l.id ? " on" : ""}`} aria-pressed={layout === l.id} title={l.label} aria-label={l.label} onClick={() => setLayout(l.id)}>
            <LayoutIcon id={l.id} />
          </button>
        ))}
      </div>
      <div className="vsep" />
      <select className="select" aria-label="Data source" title="Data source" value={provider} onChange={(e) => void switchProvider(e.target.value)}>
        {providers.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </header>
  );
}
