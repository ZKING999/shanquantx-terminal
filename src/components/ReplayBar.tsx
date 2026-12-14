import { formatDateTime, type TimeZoneMode } from "../chart/time";
import type { ReplayUi } from "../store/replay";
import { IconClose, IconPause, IconPlay, IconStepBack, IconStepFwd } from "./Icons";

const SPEEDS = [1, 2, 5, 10, 25];

interface Props {
  ui: ReplayUi;
  tz: TimeZoneMode;
  onStep(delta: number): void;
  onToggle(): void;
  onSpeed(speed: number): void;
  onSeek(index: number): void;
  onExit(): void;
}

export function ReplayBar({ ui, tz, onStep, onToggle, onSpeed, onSeek, onExit }: Props) {
  if (ui.phase === "off") return null;

  if (ui.phase === "picking") {
    return (
      <div className="replaybar picking" role="status">
        <span>Click a bar on this chart to start the replay from there.</span>
        <button className="btn small" onClick={onExit}>
          Cancel (Esc)
        </button>
      </div>
    );
  }

  const playing = ui.phase === "playing";
  return (
    <div className="replaybar" role="group" aria-label="Replay controls">
      <button className="tool sm" onClick={() => onStep(-1)} aria-label="Step back one bar" title="Step back (Left arrow)">
        <IconStepBack />
      </button>
      <button className="tool sm accent" onClick={onToggle} aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause (Space)" : "Play (Space)"}>
        {playing ? <IconPause /> : <IconPlay />}
      </button>
      <button className="tool sm" onClick={() => onStep(1)} aria-label="Step forward one bar" title="Step forward (Right arrow)">
        <IconStepFwd />
      </button>
      <select className="select small" aria-label="Replay speed" value={ui.speed} onChange={(e) => onSpeed(Number(e.target.value))}>
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s} bar{s > 1 ? "s" : ""}/s
          </option>
        ))}
      </select>
      <input className="slider" type="range" min={0} max={Math.max(ui.total - 1, 0)} value={ui.index} onChange={(e) => onSeek(Number(e.target.value))} aria-label="Replay position" />
      <span className="replay-time">{formatDateTime(ui.time, tz)}</span>
      <button className="tool sm" onClick={onExit} aria-label="Exit replay" title="Exit replay (Esc)">
        <IconClose />
      </button>
    </div>
  );
}
