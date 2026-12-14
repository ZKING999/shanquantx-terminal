import {
  ColorType,
  CrosshairMode,
  PriceScaleMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import { THEME } from "./theme";
import { crosshairFormatter, tickFormatter, type TimeZoneMode } from "./time";
import { autoBrickSize, heikinAshi, indexAtOrBefore, renko, toLine, toOhlc } from "./transform";
import type { Candle, ChartType, LinePoint, OhlcPoint } from "./types";

const RIGHT_OFFSET = 8;
const DEFAULT_VISIBLE_BARS = 140;

export interface LegendData {
  time: number;
  ohlc: boolean;
  open: number;
  high: number;
  low: number;
  close: number;
  prevClose: number | null;
  volume: number | null;
}

export interface ControllerEvents {
  onLegend(legend: LegendData | null): void;
  onNeedOlder(): void;
  onPick(time: number): void;
}

export interface ChartOptions {
  type: ChartType;
  digits: number;
  volume: boolean;
  logScale: boolean;
  magnet: boolean;
  renkoBrick: number | null; // null = auto (ATR)
  tz: TimeZoneMode;
  tfSeconds: number;
}

export interface ReplayPosition {
  index: number;
  total: number;
  time: number;
  atEnd: boolean;
}

type Point = OhlcPoint | LinePoint;
type ViewMode = "anchor" | "latest" | "fit" | "none";

const isOhlc = (p: Point): p is OhlcPoint => "open" in p;
const pointClose = (p: Point): number => (isOhlc(p) ? p.close : p.value);

/**
 * Owns one Lightweight Charts instance. React never touches the chart directly: it calls these
 * methods, so chart-type switching, live updates, lazy history and replay all live in one place.
 */
export class ChartController {
  readonly chart: IChartApi;
  private main: ISeriesApi<SeriesType> | null = null;
  private volume: ISeriesApi<"Histogram"> | null = null;
  private candles: Candle[] = [];
  private derived: Point[] = [];
  private replayIdx: number | null = null;
  private autoBrick = 1;
  private pickMode = false;
  private opts: ChartOptions;

  constructor(
    private readonly el: HTMLElement,
    private readonly ev: ControllerEvents,
    initial: ChartOptions,
  ) {
    this.opts = { ...initial };
    this.chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: THEME.bg },
        textColor: THEME.text,
        fontFamily: THEME.font,
        fontSize: 12,
      },
      grid: { vertLines: { color: THEME.grid }, horzLines: { color: THEME.grid } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: THEME.crosshair, labelBackgroundColor: THEME.label },
        horzLine: { color: THEME.crosshair, labelBackgroundColor: THEME.label },
      },
      rightPriceScale: { borderColor: THEME.border, scaleMargins: { top: 0.08, bottom: 0.1 } },
      timeScale: { borderColor: THEME.border, rightOffset: RIGHT_OFFSET, barSpacing: 9, minBarSpacing: 0.5 },
    });
    this.chart.subscribeCrosshairMove(this.onCrosshair);
    this.chart.subscribeClick(this.onClick);
    this.chart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
      if (r && r.from < 15 && this.candles.length > 0) this.ev.onNeedOlder();
    });
    this.applyTimeOptions();
    this.applyScaleOptions();
    this.rebuildSeries();
    if (this.opts.volume) this.ensureVolume();
  }

  // ---- options ----------------------------------------------------------------
  configure(next: Partial<ChartOptions>): void {
    const prev = this.opts;
    this.opts = { ...prev, ...next };
    const o = this.opts;
    if (o.tz !== prev.tz || o.tfSeconds !== prev.tfSeconds) this.applyTimeOptions();
    if (o.logScale !== prev.logScale || o.magnet !== prev.magnet || o.volume !== prev.volume || o.type !== prev.type) this.applyScaleOptions();
    if (o.digits !== prev.digits) this.applyPriceFormat();
    if (o.volume !== prev.volume) {
      if (o.volume) this.ensureVolume();
      else this.dropVolume();
    }
    if (o.type !== prev.type) {
      this.rebuildSeries();
      this.render("latest");
    } else if (o.renkoBrick !== prev.renkoBrick && o.type === "renko") {
      this.render("latest");
    } else if (o.volume && !prev.volume) {
      this.renderVolume(this.view());
    }
  }

  private applyTimeOptions(): void {
    const { tz, tfSeconds } = this.opts;
    this.chart.applyOptions({
      localization: { timeFormatter: crosshairFormatter(tz, tfSeconds < 86400) },
      timeScale: {
        timeVisible: tfSeconds < 86400,
        secondsVisible: false,
        tickMarkFormatter: tickFormatter(tz),
      },
    });
  }

  private applyScaleOptions(): void {
    this.chart.applyOptions({
      crosshair: { mode: this.opts.magnet ? CrosshairMode.Magnet : CrosshairMode.Normal },
      rightPriceScale: {
        mode: this.opts.logScale ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
        scaleMargins: { top: 0.08, bottom: this.opts.volume && this.opts.type !== "renko" ? 0.24 : 0.08 },
      },
    });
  }

  private priceFormat() {
    return { type: "price" as const, precision: this.opts.digits, minMove: Math.pow(10, -this.opts.digits) };
  }

  private applyPriceFormat(): void {
    this.main?.applyOptions({ priceFormat: this.priceFormat() });
  }

  // ---- series -----------------------------------------------------------------
  private rebuildSeries(): void {
    if (this.main) this.chart.removeSeries(this.main);
    const priceFormat = this.priceFormat();
    const { up, down, accent } = THEME;
    switch (this.opts.type) {
      case "candles":
      case "heikin":
        this.main = this.chart.addCandlestickSeries({
          upColor: up,
          downColor: down,
          borderVisible: false,
          wickUpColor: up,
          wickDownColor: down,
          priceFormat,
        });
        break;
      case "renko":
        this.main = this.chart.addCandlestickSeries({
          upColor: up,
          downColor: down,
          borderVisible: true,
          borderUpColor: up,
          borderDownColor: down,
          wickVisible: false,
          priceFormat,
        });
        break;
      case "bars":
        this.main = this.chart.addBarSeries({ upColor: up, downColor: down, thinBars: false, priceFormat });
        break;
      case "line":
        this.main = this.chart.addLineSeries({ color: accent, lineWidth: 2, priceFormat });
        break;
      case "area":
        this.main = this.chart.addAreaSeries({
          lineColor: accent,
          topColor: "rgba(217,164,65,0.28)",
          bottomColor: "rgba(217,164,65,0.02)",
          lineWidth: 2,
          priceFormat,
        });
        break;
    }
  }

  private ensureVolume(): void {
    if (this.volume) return;
    this.volume = this.chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
      lastValueVisible: false,
      priceLineVisible: false,
    });
    this.chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
  }

  private dropVolume(): void {
    if (this.volume) this.chart.removeSeries(this.volume);
    this.volume = null;
  }

  // ---- data -------------------------------------------------------------------
  private view(): Candle[] {
    return this.replayIdx === null ? this.candles : this.candles.slice(0, this.replayIdx + 1);
  }

  private brickSize(): number {
    return this.opts.renkoBrick && this.opts.renkoBrick > 0 ? this.opts.renkoBrick : this.autoBrick;
  }

  /** Brick size currently in effect (shown in the UI when the setting is on Auto). */
  effectiveBrick(): number {
    return this.brickSize();
  }

  private derive(src: Candle[]): Point[] {
    switch (this.opts.type) {
      case "candles":
      case "bars":
        return src.map(toOhlc);
      case "heikin":
        return heikinAshi(src);
      case "line":
      case "area":
        return src.map(toLine);
      case "renko":
        return renko(src, this.brickSize());
    }
  }

  private volumePoint = (c: Candle) => ({
    time: c.time as Time,
    value: c.volume,
    color: c.close >= c.open ? THEME.upSoft : THEME.downSoft,
  });

  private renderVolume(src: Candle[]): void {
    if (!this.volume) return;
    this.volume.setData(this.opts.type === "renko" ? [] : src.map(this.volumePoint));
  }

  private showLatest(width: number): void {
    const n = this.derived.length;
    if (n === 0) return;
    const w = Math.min(Math.max(width, 20), 3000);
    this.chart.timeScale().setVisibleLogicalRange({ from: n - 1 + RIGHT_OFFSET - w, to: n - 1 + RIGHT_OFFSET });
  }

  private render(view: ViewMode): void {
    if (!this.main) return;
    const ts = this.chart.timeScale();
    const prev = ts.getVisibleLogicalRange();
    const anchorIdx = prev ? Math.max(0, Math.ceil(prev.from)) : 0;
    const anchorTime = this.derived[anchorIdx]?.time;

    const src = this.view();
    this.derived = this.derive(src);
    this.main.setData(this.derived as never);
    this.renderVolume(src);

    if (view === "fit") ts.fitContent();
    else if (view === "latest") this.showLatest(prev ? prev.to - prev.from : DEFAULT_VISIBLE_BARS);
    else if (view === "anchor" && prev && anchorTime !== undefined) {
      const i = indexAtOrBefore(this.derived, anchorTime);
      if (i >= 0) {
        const frac = prev.from - anchorIdx;
        ts.setVisibleLogicalRange({ from: i + frac, to: i + frac + (prev.to - prev.from) });
      }
    }
    this.emitLegend(null);
  }

  /** Replace everything (symbol / timeframe / provider changed). */
  setCandles(candles: Candle[]): void {
    this.candles = candles;
    this.replayIdx = null;
    this.autoBrick = autoBrickSize(candles);
    this.render("latest");
  }

  /** Older history loaded while scrolling left. Keeps the visible bars exactly where they were. */
  prepend(older: Candle[]): void {
    if (older.length === 0) return;
    this.candles = [...older, ...this.candles];
    if (this.replayIdx !== null) this.replayIdx += older.length;
    this.render("anchor");
  }

  firstTime(): number | null {
    return this.candles.length ? this.candles[0].time : null;
  }

  hasData(): boolean {
    return this.candles.length > 0;
  }

  /** Live candle from the stream: replaces the forming bar or appends a new one. */
  applyLive(c: Candle): void {
    const n = this.candles.length;
    if (n === 0) return;
    const last = this.candles[n - 1];
    if (c.time === last.time) this.candles[n - 1] = c;
    else if (c.time > last.time) this.candles.push(c);
    else return;
    if (this.replayIdx === null) this.pushLast();
  }

  /** Cheap incremental update of the last visible bar (Renko is rebuilt: bricks can appear/disappear). */
  private pushLast(): void {
    const src = this.view();
    const last = src[src.length - 1];
    if (!this.main || !last) return;
    const type = this.opts.type;
    if (type === "renko") {
      this.render("none");
      return;
    }
    let point: Point;
    if (type === "heikin") point = heikinAshi(src.slice(-60)).at(-1)!;
    else if (type === "line" || type === "area") point = toLine(last);
    else point = toOhlc(last);
    this.main.update(point as never);
    this.volume?.update(this.volumePoint(last));
    const d = this.derived;
    if (d.length && d[d.length - 1].time === point.time) d[d.length - 1] = point;
    else d.push(point);
    this.emitLegend(null);
  }

  // ---- crosshair legend ---------------------------------------------------------
  private onCrosshair = (p: MouseEventParams<Time>): void => {
    this.emitLegend(p.time === undefined ? null : (p.time as number));
  };

  private emitLegend(time: number | null): void {
    const d = this.derived;
    if (d.length === 0) {
      this.ev.onLegend(null);
      return;
    }
    const i = time === null ? d.length - 1 : Math.max(0, indexAtOrBefore(d, time));
    const pt = d[i];
    const prev = i > 0 ? d[i - 1] : null;
    const raw = this.opts.type === "renko" ? undefined : this.candles[indexAtOrBefore(this.candles, pt.time)];
    const close = pointClose(pt);
    this.ev.onLegend({
      time: pt.time,
      ohlc: isOhlc(pt),
      open: isOhlc(pt) ? pt.open : close,
      high: isOhlc(pt) ? pt.high : close,
      low: isOhlc(pt) ? pt.low : close,
      close,
      prevClose: prev ? pointClose(prev) : null,
      volume: raw && raw.time === pt.time ? raw.volume : null,
    });
  }

  // ---- replay -------------------------------------------------------------------
  setPickMode(on: boolean): void {
    this.pickMode = on;
    this.el.classList.toggle("pick-mode", on);
  }

  private onClick = (p: MouseEventParams<Time>): void => {
    if (this.pickMode && p.time !== undefined) this.ev.onPick(p.time as number);
  };

  private position(): ReplayPosition {
    const idx = this.replayIdx ?? this.candles.length - 1;
    return { index: idx, total: this.candles.length, time: this.candles[idx]?.time ?? 0, atEnd: idx >= this.candles.length - 1 };
  }

  startReplay(time: number): ReplayPosition {
    this.replayIdx = Math.max(0, indexAtOrBefore(this.candles, time));
    this.render("latest");
    return this.position();
  }

  replaySeek(index: number): ReplayPosition {
    this.replayIdx = Math.min(Math.max(0, Math.round(index)), this.candles.length - 1);
    this.render("latest");
    return this.position();
  }

  replayStep(delta: number): ReplayPosition {
    if (this.replayIdx === null) return this.position();
    const next = Math.min(Math.max(0, this.replayIdx + delta), this.candles.length - 1);
    if (next === this.replayIdx) return this.position();
    this.replayIdx = next;
    if (delta === 1) this.pushLast();
    else this.render("latest");
    return this.position();
  }

  exitReplay(): void {
    if (this.replayIdx === null) return;
    this.replayIdx = null;
    this.render("latest");
  }

  // ---- toolbar commands -------------------------------------------------------------
  fit(): void {
    this.chart.timeScale().fitContent();
  }

  goLatest(): void {
    const r = this.chart.timeScale().getVisibleLogicalRange();
    this.showLatest(r ? r.to - r.from : DEFAULT_VISIBLE_BARS);
  }

  screenshot(): string {
    return this.chart.takeScreenshot().toDataURL("image/png");
  }

  destroy(): void {
    this.chart.remove();
  }
}
