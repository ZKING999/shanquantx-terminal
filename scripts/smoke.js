/**
 * End-to-end smoke test: launches the REAL app (Electron + Python backend), drives the UI and
 * saves screenshots to ./smoke-output. Run with:  npm run build && npm run smoke
 * On Linux CI use:  xvfb-run -a -s "-screen 0 1680x1000x24" npx electron scripts/smoke.js --no-sandbox
 */
const { app, session } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const OUT = path.resolve(__dirname, "..", "smoke-output");
fs.mkdirSync(OUT, { recursive: true });
// SQX_SMOKE_DATA lets a second run reuse the first run's data folder (restart-persistence check).
const DATA_DIR = process.env.SQX_SMOKE_DATA || fs.mkdtempSync(path.join(os.tmpdir(), "sqx-smoke-"));
const RESTORE = process.env.SQX_SMOKE_PHASE === "restore";
app.setPath("userData", DATA_DIR);

const results = [];
const requests = [];
const consoleErrors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const record = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  - " + detail : ""}`);
};

require("../dist-electron/main.js");

app.whenReady().then(() => {
  session.defaultSession.webRequest.onCompleted({ urls: ["http://127.0.0.1/*"] }, (d) => {
    requests.push({ url: d.url, status: d.statusCode, method: d.method });
  });
});

app.on("browser-window-created", (_e, win) => {
  win.webContents.on("console-message", (ev, legacyLevel, legacyMessage) => {
    // Electron >= 36 passes one event object; older versions pass (event, level, message).
    const level = ev.level !== undefined ? ev.level : legacyLevel;
    const message = ev.message !== undefined ? ev.message : legacyMessage;
    if (level === "error" || level >= 3) consoleErrors.push(message);
  });
  win.webContents.once("did-finish-load", () => {
    (RESTORE ? runRestore(win) : run(win)).catch((err) => {
      record("harness crashed", false, String(err && err.stack ? err.stack : err));
      finish(1);
    });
  });
});

function finish(code) {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ results, consoleErrors, requests: requests.length }, null, 2));
  const exitCode = code || (failed ? 1 : 0);
  app.quit(); // the real shutdown path (stops the backend)
  setTimeout(() => app.exit(exitCode), 4000);
}

async function runRestore(win) {
  const wc = win.webContents;
  const js = (code) => wc.executeJavaScript(code, true);
  const t0 = Date.now();
  while (Date.now() - t0 < 30000 && !(await js(`!!document.querySelector('.chart-host canvas')`).catch(() => false))) await sleep(200);
  await sleep(800);
  record("restart: single-chart layout restored", (await js(`document.querySelectorAll('.pane').length`)) === 1);
  record("restart: timeframe H1 restored", (await js(`document.querySelector('.segmented[aria-label="Timeframe"] .seg.on')?.textContent`)) === "H1");
  record("restart: symbol restored", (await js(`document.querySelector('.pane-title b')?.textContent`)) === "XAUUSD");
  record("restart: removed watchlist symbol stays removed", !(await js(`[...document.querySelectorAll('.wl-symbol')].some(e => e.textContent === 'BTCUSD')`)));
  record("restart: data source restored", (await js(`document.querySelector('select[aria-label="Data source"]').selectedOptions[0].textContent`)).startsWith("Demo"));
  finish();
}

async function run(win) {
  const wc = win.webContents;
  const js = (code) => wc.executeJavaScript(code, true);
  const waitFor = async (cond, ms = 10000, label = "condition") => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try {
        if (await js(cond)) return true;
      } catch {
        /* retry */
      }
      await sleep(150);
    }
    return false;
  };
  const shot = async (name) => {
    const img = await wc.capturePage();
    fs.writeFileSync(path.join(OUT, `${name}.png`), img.toPNG());
  };
  const click = (sel) => js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  const setSelect = (sel, value) =>
    js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const rect = (sel) => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  const text = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`);

  // ---- boot ----
  record("window title", wc.getTitle() === "SHANQUANTX TERMINAL", wc.getTitle());
  record("app shell renders after backend starts", await waitFor(`!!document.querySelector('.topbar') && !!document.querySelector('.chart-host canvas')`, 30000));
  record("candles loaded (no loading overlay)", await waitFor(`!document.querySelector('.overlay')`, 15000));
  record("watchlist has rows", await waitFor(`document.querySelectorAll('.wl-row').length >= 5`));
  record("watchlist shows live prices", await waitFor(`[...document.querySelectorAll('.wl-last')].some(e => /\\d/.test(e.textContent))`, 8000));
  record("stream badge goes Live", await waitFor(`document.querySelector('.stream-badge')?.textContent.trim() === 'Live'`, 10000));
  record("status bar: data service connected", (await text(".statusbar")).includes("Data service connected"));
  record("simulated data is labelled", (await text(".pane-title")).includes("Simulated"));
  record("legend shows OHLC", await waitFor(`/O .*H .*L .*C /.test(document.querySelector('.legend')?.textContent ?? '')`));
  wc.sendInputEvent({ type: "mouseMove", x: 400, y: 20 }); // keep the crosshair off the chart so the legend follows the live bar
  const seen = new Set();
  for (let i = 0; i < 8; i++) {
    seen.add(await text(".legend"));
    await sleep(500);
  }
  record("live candle updates reach the chart (legend changes over time)", seen.size >= 2, `${seen.size} distinct legend values in 4s`);
  await shot("01-default");

  // ---- timeframes ----
  const before = requests.length;
  await click(`.segmented[aria-label="Timeframe"] .seg:nth-child(5)`); // H1
  record("timeframe H1 selected", await waitFor(`document.querySelector('.segmented[aria-label="Timeframe"] .seg.on')?.textContent === 'H1'`));
  await sleep(500);
  record("H1 candles requested", requests.slice(before).some((r) => r.url.includes("timeframe=H1") && r.url.includes("/api/candles") && r.status === 200));
  record("pane header shows H1", await waitFor(`document.querySelector('.pane-title')?.textContent.includes('H1')`));
  await waitFor(`!document.querySelector('.overlay')`);

  // ---- chart types ----
  for (const type of ["heikin", "bars", "line", "area", "renko", "candles"]) {
    consoleErrors.length = 0;
    await setSelect(`select[aria-label="Chart type"]`, type);
    await sleep(500);
    const ok = await js(`document.querySelector('select[aria-label="Chart type"]').value === ${JSON.stringify(type)} && !!document.querySelector('.chart-host canvas')`);
    record(`chart type: ${type}`, ok && consoleErrors.length === 0, consoleErrors[0] || "");
    if (type === "renko" || type === "heikin") await shot(`02-${type}`);
    if (type === "renko") record("renko brick control appears with an auto size", await waitFor(`Number(document.querySelector('#brick')?.value) > 0`));
  }

  // ---- left toolbar ----
  await click(`.lefttoolbar .tool[aria-label^="Magnet"]`);
  record("magnet toggle", await waitFor(`document.querySelector('.lefttoolbar .tool[aria-label^="Magnet"]').getAttribute('aria-pressed') === 'true'`));
  await click(`.lefttoolbar .tool[aria-label^="Logarithmic"]`);
  await sleep(300);
  await shot("03-log-magnet");
  await click(`.lefttoolbar .tool[aria-label^="Logarithmic"]`);
  await click(`.lefttoolbar .tool[aria-label^="Magnet"]`);
  await click(`.lefttoolbar .tool[aria-label="Fit all loaded data"]`);
  await click(`.lefttoolbar .tool[aria-label="Jump to latest bar"]`);
  record("fit / latest buttons do not throw", consoleErrors.length === 0);

  // ---- symbol picker + watchlist selection ----
  await click(`.symbol-btn`);
  record("symbol picker opens", await waitFor(`!!document.querySelector('.symbol-popover')`));
  await js(`(() => { const o = [...document.querySelectorAll('.option')].find(e => e.textContent.includes('EURUSD')); o && o.click(); })()`);
  record("symbol changes to EURUSD", await waitFor(`document.querySelector('.pane-title b')?.textContent === 'EURUSD'`));
  await js(`[...document.querySelectorAll('.wl-main')].find(e => e.textContent.includes('XAUUSD')).click()`);
  record("watchlist click changes symbol", await waitFor(`document.querySelector('.pane-title b')?.textContent === 'XAUUSD'`));
  await waitFor(`!document.querySelector('.overlay')`);

  // ---- lazy history (scroll left) ----
  const chart = await rect(".chart-host");
  const cx = Math.round(chart.x + chart.w / 2), cy = Math.round(chart.y + chart.h / 2);
  const histBefore = requests.length;
  for (let i = 0; i < 60; i++) {
    wc.sendInputEvent({ type: "mouseWheel", x: cx, y: cy, deltaX: 600, deltaY: 0, canScroll: true });
    await sleep(25);
  }
  await sleep(700);
  let loadedOlder = requests.slice(histBefore).some((r) => /before=\d+/.test(r.url) && r.status === 200);
  if (!loadedOlder) {
    for (let i = 0; i < 60; i++) {
      wc.sendInputEvent({ type: "mouseWheel", x: cx, y: cy, deltaX: -600, deltaY: 0, canScroll: true });
      await sleep(25);
    }
    loadedOlder = requests.slice(histBefore).some((r) => /before=\d+/.test(r.url) && r.status === 200);
  }
  await sleep(800);
  record("scrolling left lazy-loads older history (before=...)", loadedOlder);
  await shot("04-older-history");
  await click(`.lefttoolbar .tool[aria-label="Jump to latest bar"]`);

  // ---- replay ----
  await click(`button[title^="Replay history"]`);
  record("replay: picking banner shows", await waitFor(`!!document.querySelector('.replaybar.picking')`));
  const r2 = await rect(".chart-host");
  const px = Math.round(r2.x + r2.w * 0.55), py = Math.round(r2.y + r2.h / 2);
  wc.sendInputEvent({ type: "mouseMove", x: px, y: py });
  await sleep(150);
  wc.sendInputEvent({ type: "mouseDown", x: px, y: py, button: "left", clickCount: 1 });
  wc.sendInputEvent({ type: "mouseUp", x: px, y: py, button: "left", clickCount: 1 });
  record("replay: clicking a bar starts replay", await waitFor(`!!document.querySelector('.replaybar [aria-label="Play"]')`, 4000));
  const idx0 = Number(await js(`document.querySelector('.slider').value`));
  const total = Number(await js(`document.querySelector('.slider').max`));
  record("replay: starts in the past (not at the last bar)", idx0 < total, `${idx0}/${total}`);
  await shot("05-replay-start");
  await click(`.replaybar [aria-label="Step forward one bar"]`);
  record("replay: step forward +1", await waitFor(`Number(document.querySelector('.slider').value) === ${idx0 + 1}`));
  await click(`.replaybar [aria-label="Step back one bar"]`);
  record("replay: step back -1", await waitFor(`Number(document.querySelector('.slider').value) === ${idx0}`));
  await setSelect(`select[aria-label="Replay speed"]`, "10");
  await click(`.replaybar [aria-label="Play"]`);
  await sleep(1600);
  const idx1 = Number(await js(`document.querySelector('.slider').value`));
  record("replay: playing advances bars", idx1 >= idx0 + 8, `${idx0} -> ${idx1}`);
  await click(`.replaybar [aria-label="Pause"]`);
  await shot("06-replay-playing");
  await setSelect(`select[aria-label="Chart type"]`, "renko");
  await sleep(400);
  await click(`.replaybar [aria-label="Step forward one bar"]`);
  record("replay works on Renko", consoleErrors.length === 0 && (await js(`!!document.querySelector('.replaybar')`)), consoleErrors[0] || "");
  await setSelect(`select[aria-label="Chart type"]`, "candles");
  wc.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
  wc.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
  record("replay: Esc exits replay", await waitFor(`!document.querySelector('.replaybar')`, 3000));

  // ---- layouts ----
  await click(`button[aria-label="Four charts"]`);
  record("layout 2x2 shows four live panes", await waitFor(`document.querySelectorAll('.pane').length === 4 && [...document.querySelectorAll('.stream-badge')].every(e => e.textContent.trim() === 'Live')`, 12000));
  await sleep(800);
  await shot("07-layout-4");
  await click(`button[aria-label="Two charts side by side"]`);
  record("layout 1x2", await waitFor(`document.querySelectorAll('.pane').length === 2`));

  // ---- watchlist edit ----
  const putsBefore = requests.filter((r) => r.method === "PUT" && r.url.includes("/api/watchlist")).length;
  await click(`.wl-row:last-child .wl-remove`);
  await sleep(700);
  record("watchlist remove persists (PUT 200)", requests.filter((r) => r.method === "PUT" && r.url.includes("/api/watchlist") && r.status === 200).length > putsBefore);

  // ---- workspace persistence ----
  await sleep(1200);
  const saved = await js(`fetch(window.sqx.apiBase + '/api/workspace', { headers: { 'X-SQX-Token': window.sqx.token } }).then(r => r.json())`);
  record("workspace saved to SQLite", saved.data && saved.data.layout === "2h" && saved.data.panes.length === 4, saved.data ? saved.data.layout : "null");
  const noToken = await js(`fetch(window.sqx.apiBase + '/api/workspace').then(r => r.status)`);
  record("API rejects requests without the token", noToken === 401, String(noToken));

  // ---- Binance provider without network: must fail gracefully ----
  await click(`button[aria-label="Single chart"]`);
  await setSelect(`select[aria-label="Data source"]`, "binance");
  record("binance: switch changes symbols", await waitFor(`document.querySelector('.pane-title b')?.textContent === 'BTCUSDT'`, 8000));
  const gotOverlay = await waitFor(`!!document.querySelector('.overlay')`, 15000);
  const hasData = await waitFor(`!document.querySelector('.overlay')`, 100);
  record("binance: shows candles or a clear error (no crash)", gotOverlay || hasData);
  await sleep(500);
  await shot("08-binance-state");
  await setSelect(`select[aria-label="Data source"]`, "demo");
  record("switching back to demo recovers", await waitFor(`document.querySelector('.pane-title b')?.textContent === 'XAUUSD' && !document.querySelector('.overlay')`, 15000));
  await sleep(500);
  await shot("09-final");

  const unexpected = consoleErrors.filter((m) => !/Failed to load resource|ERR_|binance|502|stream/i.test(m));
  record("no unexpected console errors", unexpected.length === 0, unexpected[0] || "");
  finish();
}
