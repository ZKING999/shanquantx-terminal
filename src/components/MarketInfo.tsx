import { useMarket } from "../store/market";
import { activePane, useWorkspace } from "../store/workspace";

export function MarketInfo() {
  const provider = useWorkspace((s) => s.provider);
  const symbol = useWorkspace((s) => activePane(s).symbol);
  const info = useMarket((s) => s.symbols[provider]?.find((x) => x.symbol === symbol));
  const q = useMarket((s) => s.quotes[symbol]);
  const d = info?.digits ?? 2;
  const f = (n?: number) => (n === undefined ? "-" : n.toFixed(d));
  const spread = q ? (q.ask - q.bid).toFixed(d) : "-";
  return (
    <section className="marketinfo" aria-label="Market information">
      <div className="panel-head">
        <h2>{symbol}</h2>
        <span className="muted">{info?.category}</span>
      </div>
      <p className="info-desc">{info?.description}</p>
      <dl className="kv num">
        <dt>Bid</dt>
        <dd>{f(q?.bid)}</dd>
        <dt>Ask</dt>
        <dd>{f(q?.ask)}</dd>
        <dt>Spread</dt>
        <dd>{spread}</dd>
        <dt>24h high</dt>
        <dd>{f(q?.high)}</dd>
        <dt>24h low</dt>
        <dd>{f(q?.low)}</dd>
        <dt>24h change</dt>
        <dd className={q ? (q.change_pct >= 0 ? "up" : "down") : ""}>{q ? `${q.change_pct >= 0 ? "+" : ""}${q.change_pct.toFixed(2)}%` : "-"}</dd>
        <dt>Price digits</dt>
        <dd>{info ? info.digits : "-"}</dd>
      </dl>
    </section>
  );
}
