import type { Candle } from "../chart/types";
import { wsUrl } from "./client";

export type StreamState = "connecting" | "live" | "reconnecting" | "error";

interface Sub {
  provider: string;
  symbol: string;
  timeframe: string;
  onCandle(c: Candle): void;
  onStatus(state: StreamState, message: string): void;
}

/** One shared WebSocket for every chart pane. Reconnects with backoff and re-subscribes. */
class StreamClient {
  private ws: WebSocket | null = null;
  private subs = new Map<string, Sub>();
  private open = false;
  private attempt = 0;
  private timer: number | undefined;

  subscribe(id: string, sub: Sub): () => void {
    this.subs.set(id, sub);
    if (this.open) this.sendSubscribe(id, sub);
    else this.connect();
    return () => this.unsubscribe(id, sub);
  }

  private unsubscribe(id: string, sub: Sub): void {
    if (this.subs.get(id) !== sub) return; // already replaced by a newer subscription
    this.subs.delete(id);
    if (this.open) this.send({ action: "unsubscribe", id });
  }

  private send(msg: object): void {
    if (this.ws && this.open) this.ws.send(JSON.stringify(msg));
  }

  private sendSubscribe(id: string, s: Sub): void {
    this.send({ action: "subscribe", id, provider: s.provider, symbol: s.symbol, timeframe: s.timeframe });
  }

  private connect(): void {
    if (this.ws || this.timer !== undefined) return;
    const ws = new WebSocket(wsUrl());
    this.ws = ws;
    ws.onopen = () => {
      this.open = true;
      this.attempt = 0;
      this.subs.forEach((s, id) => this.sendSubscribe(id, s));
    };
    ws.onmessage = (ev) => {
      let msg: { type: string; id: string; symbol?: string; timeframe?: string; candle?: Candle; state?: StreamState; message?: string };
      try {
        msg = JSON.parse(ev.data as string);
      } catch {
        return;
      }
      const sub = this.subs.get(msg.id);
      if (!sub) return;
      if (msg.type === "candle" && msg.candle) {
        if (msg.symbol === sub.symbol && msg.timeframe === sub.timeframe) sub.onCandle(msg.candle);
      } else if (msg.type === "status" && msg.state) {
        const stale = msg.symbol !== undefined && (msg.symbol !== sub.symbol || msg.timeframe !== sub.timeframe);
        if (!stale) sub.onStatus(msg.state, msg.message ?? "");
      }
    };
    ws.onclose = () => {
      this.open = false;
      this.ws = null;
      if (this.subs.size === 0) return;
      this.subs.forEach((s) => s.onStatus("reconnecting", "Connection to the data service was lost"));
      const delay = Math.min(1000 * 2 ** this.attempt++, 15000);
      this.timer = window.setTimeout(() => {
        this.timer = undefined;
        this.connect();
      }, delay);
    };
    ws.onerror = () => ws.close();
  }
}

export const stream = new StreamClient();
