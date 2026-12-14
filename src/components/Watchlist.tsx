import { useEffect, useRef, useState } from "react";
import { setSymbol } from "../actions";
import type { Quote } from "../api/types";
import { log } from "../store/log";
import { useMarket } from "../store/market";
import { activePane, useWorkspace } from "../store/workspace";
import { IconClose } from "./Icons";

function Row({ symbol, digits, quote, selected, onPick, onRemove }: { symbol: string; digits: number; quote?: Quote; selected: boolean; onPick(): void; onRemove(): void }) {
  const prev = useRef<number | undefined>(undefined);
  const [flash, setFlash] = useState<"" | "up" | "down">("");
  useEffect(() => {
    if (!quote) return;
    if (prev.current !== undefined && quote.last !== prev.current) {
      setFlash(quote.last > prev.current ? "up" : "down");
      const t = window.setTimeout(() => setFlash(""), 450);
      prev.current = quote.last;
      return () => window.clearTimeout(t);
    }
    prev.current = quote.last;
  }, [quote]);
  const dir = quote ? (quote.change_pct >= 0 ? "up" : "down") : "";
  return (
    <div className={`wl-row${selected ? " selected" : ""}`}>
      <button className="wl-main" onClick={onPick} aria-current={selected}>
        <span className="wl-symbol">{symbol}</span>
        <span className={`wl-last num ${flash}`}>{quote ? quote.last.toFixed(digits) : "-"}</span>
        <span className={`wl-chg num ${dir}`}>{quote ? `${quote.change_pct >= 0 ? "+" : ""}${quote.change_pct.toFixed(2)}%` : ""}</span>
      </button>
      <button className="wl-remove" onClick={onRemove} aria-label={`Remove ${symbol} from watchlist`} title="Remove">
        <IconClose />
      </button>
    </div>
  );
}

export function Watchlist() {
  const provider = useWorkspace((s) => s.provider);
  const current = useWorkspace((s) => activePane(s).symbol);
  const list = useMarket((s) => s.watchlists[provider]) ?? [];
  const symbols = useMarket((s) => s.symbols[provider]) ?? [];
  const quotes = useMarket((s) => s.quotes);
  const setWatchlist = useMarket((s) => s.setWatchlist);
  const digitsOf = (sym: string) => symbols.find((s) => s.symbol === sym)?.digits ?? 2;
  const addable = symbols.filter((s) => !list.includes(s.symbol));

  const save = (next: string[]) => setWatchlist(provider, next).catch((e: Error) => log.error(`Could not save watchlist: ${e.message}`));

  return (
    <section className="watchlist" aria-label="Watchlist">
      <div className="panel-head">
        <h2>Watchlist</h2>
        <select className="select small" aria-label="Add symbol to watchlist" value="" disabled={addable.length === 0} onChange={(e) => e.target.value && save([...list, e.target.value])}>
          <option value="">{addable.length === 0 ? "All added" : "Add symbol"}</option>
          {addable.map((s) => (
            <option key={s.symbol} value={s.symbol}>
              {s.symbol}
            </option>
          ))}
        </select>
      </div>
      <div className="wl-cols">
        <span>Symbol</span>
        <span>Last</span>
        <span>24h</span>
      </div>
      <div className="wl-body">
        {list.length === 0 && <div className="empty">Your watchlist is empty. Use "Add symbol" above.</div>}
        {list.map((sym) => (
          <Row key={sym} symbol={sym} digits={digitsOf(sym)} quote={quotes[sym]} selected={sym === current} onPick={() => setSymbol(sym)} onRemove={() => save(list.filter((s) => s !== sym))} />
        ))}
      </div>
    </section>
  );
}
