import { useEffect, useMemo, useRef, useState } from "react";
import { setSymbol } from "../actions";
import { useMarket } from "../store/market";
import { activePane, useWorkspace } from "../store/workspace";
import { IconChevron } from "./Icons";

export function SymbolPicker() {
  const provider = useWorkspace((s) => s.provider);
  const symbol = useWorkspace((s) => activePane(s).symbol);
  const list = useMarket((s) => s.symbols[provider]) ?? [];
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const hits = list.filter((s) => !needle || s.symbol.toLowerCase().includes(needle) || s.description.toLowerCase().includes(needle));
    const by = new Map<string, typeof hits>();
    hits.forEach((s) => by.set(s.category, [...(by.get(s.category) ?? []), s]));
    return [...by.entries()];
  }, [list, q]);

  const choose = (s: string) => {
    setSymbol(s);
    setOpen(false);
    setQ("");
  };

  return (
    <div className="popover-root" ref={root}>
      <button className="btn symbol-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} title="Change symbol">
        <span className="symbol-name">{symbol}</span>
        <IconChevron />
      </button>
      {open && (
        <div className="popover symbol-popover" role="listbox" aria-label="Symbols">
          <input
            ref={input}
            className="input"
            placeholder="Search symbol or name"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && groups[0]) choose(groups[0][1][0].symbol);
            }}
          />
          <div className="popover-list">
            {groups.length === 0 && <div className="empty">No symbol matches "{q}".</div>}
            {groups.map(([cat, items]) => (
              <div key={cat}>
                <div className="group-title">{cat}</div>
                {items.map((s) => (
                  <button key={s.symbol} role="option" aria-selected={s.symbol === symbol} className={`option${s.symbol === symbol ? " selected" : ""}`} onClick={() => choose(s.symbol)}>
                    <span className="option-symbol">{s.symbol}</span>
                    <span className="option-desc">{s.description}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
