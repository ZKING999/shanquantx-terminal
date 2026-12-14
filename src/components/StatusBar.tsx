import { useEffect, useState } from "react";
import { appInfo } from "../api/client";
import { useMarket } from "../store/market";
import { useWorkspace } from "../store/workspace";

export function StatusBar() {
  const backend = useMarket((s) => s.backend);
  const provider = useWorkspace((s) => s.provider);
  const info = useMarket((s) => s.providers.find((p) => p.id === provider));
  const tz = useWorkspace((s) => s.tz);
  const setTz = useWorkspace((s) => s.setTz);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const clock = now.toLocaleTimeString("en-GB", { hour12: false, timeZone: tz === "UTC" ? "UTC" : undefined });

  return (
    <footer className="statusbar">
      <span className={`dot ${backend}`} aria-hidden="true" />
      <span>{backend === "ok" ? "Data service connected" : backend === "connecting" ? "Connecting to data service" : "Data service unavailable"}</span>
      <span className="sep">|</span>
      <span>{info?.name ?? provider}</span>
      {info?.is_simulated && <span className="chip warn">Simulated prices</span>}
      <div className="spacer" />
      <button className="btn small ghost" onClick={() => setTz(tz === "UTC" ? "local" : "UTC")} title="Switch chart and clock between UTC and your computer's time zone">
        {clock} {tz === "UTC" ? "UTC" : "Local"}
      </button>
      <span className="sep">|</span>
      <span>
        Charts by{" "}
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
          TradingView Lightweight Charts
        </a>
      </span>
      <span className="sep">|</span>
      <span>SHANQUANTX TERMINAL v{appInfo.version} - Developed by ShanQuantX | Shan Creative Studio</span>
    </footer>
  );
}
