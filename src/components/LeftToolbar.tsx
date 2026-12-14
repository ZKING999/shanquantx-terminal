import type { ReactNode } from "react";
import { savePng } from "../api/client";
import { getController } from "../chart/registry";
import { log } from "../store/log";
import { activePane, useWorkspace } from "../store/workspace";
import { IconCamera, IconFit, IconLatest, IconLog, IconMagnet, IconVolume } from "./Icons";

function Tool(props: { label: string; onClick: () => void; pressed?: boolean; children: ReactNode }) {
  return (
    <button className={`tool${props.pressed ? " on" : ""}`} onClick={props.onClick} aria-label={props.label} title={props.label} aria-pressed={props.pressed}>
      {props.children}
    </button>
  );
}

export function LeftToolbar() {
  const pane = useWorkspace(activePane);
  const patchActive = useWorkspace((s) => s.patchActive);
  const ctl = () => getController(pane.id);

  const shot = async () => {
    const c = ctl();
    if (!c) return;
    try {
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      const saved = await savePng(c.screenshot(), `SQX-${pane.symbol}-${pane.timeframe}-${stamp}.png`);
      if (saved) log.info(`Screenshot saved: ${saved}`);
    } catch (e) {
      log.error(`Screenshot failed: ${(e as Error).message}`);
    }
  };

  return (
    <nav className="lefttoolbar" aria-label="Chart tools">
      <Tool label="Magnet crosshair (snaps to the nearest price)" pressed={pane.magnet} onClick={() => patchActive({ magnet: !pane.magnet })}>
        <IconMagnet />
      </Tool>
      <Tool label="Volume bars" pressed={pane.volume} onClick={() => patchActive({ volume: !pane.volume })}>
        <IconVolume />
      </Tool>
      <Tool label="Logarithmic price scale" pressed={pane.logScale} onClick={() => patchActive({ logScale: !pane.logScale })}>
        <IconLog />
      </Tool>
      <div className="hsep" />
      <Tool label="Fit all loaded data" onClick={() => ctl()?.fit()}>
        <IconFit />
      </Tool>
      <Tool label="Jump to latest bar" onClick={() => ctl()?.goLatest()}>
        <IconLatest />
      </Tool>
      <Tool label="Save chart as PNG" onClick={() => void shot()}>
        <IconCamera />
      </Tool>
    </nav>
  );
}
