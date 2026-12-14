import { useLog, useStreams } from "../store/log";
import { useWorkspace } from "../store/workspace";
import { IconChevron } from "./Icons";

const time = (ts: number) => new Date(ts).toLocaleTimeString("en-GB", { hour12: false });

export function BottomPanel() {
  const open = useWorkspace((s) => s.bottomOpen);
  const toggle = useWorkspace((s) => s.toggleBottom);
  const entries = useLog((s) => s.entries);
  const clear = useLog((s) => s.clear);
  const streams = useStreams((s) => s.streams);
  const rows = Object.entries(streams).sort(([a], [b]) => a.localeCompare(b));

  return (
    <section className={`bottom${open ? "" : " collapsed"}`} aria-label="Terminal">
      <div className="bottom-head">
        <h2>Terminal</h2>
        <div className="spacer" />
        <button className="tool sm" onClick={toggle} aria-expanded={open} aria-label={open ? "Collapse terminal" : "Expand terminal"} title={open ? "Collapse" : "Expand"}>
          <IconChevron up={!open} />
        </button>
      </div>
      {open && (
        <div className="bottom-body">
          <div className="bottom-col trading">
            <h3>Trading</h3>
            <p className="empty">No broker account connected. Order entry, positions, orders and account balance arrive with MT5 integration (Phase 4).</p>
          </div>
          <div className="bottom-col streams">
            <h3>Live streams</h3>
            <table>
              <thead>
                <tr>
                  <th>Chart</th>
                  <th>Symbol</th>
                  <th>Timeframe</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([id, s]) => (
                  <tr key={id}>
                    <td>{id.replace("pane-", "Chart ")}</td>
                    <td>{s.symbol}</td>
                    <td>{s.timeframe}</td>
                    <td className={`state ${s.state}`}>{s.state}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bottom-col events">
            <div className="col-head">
              <h3>Event log</h3>
              <button className="btn small" onClick={clear} disabled={entries.length === 0}>
                Clear
              </button>
            </div>
            <div className="log" role="log">
              {entries.length === 0 && <div className="empty">Nothing logged yet.</div>}
              {[...entries].reverse().map((e) => (
                <div key={e.id} className={`log-row ${e.level}`}>
                  <span className="num">{time(e.ts)}</span>
                  <span>{e.message}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
