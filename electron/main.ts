import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from "electron";
import { ChildProcess, spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const ROOT = path.resolve(__dirname, "..");
const APP_NAME = "SHANQUANTX TERMINAL";

let backend: ChildProcess | null = null;
let backendLog = "";
let quitting = false;
let win: BrowserWindow | null = null;
const APP_VERSION: string = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version as string;
  } catch {
    return app.getVersion();
  }
})();
let config = { apiBase: "", token: "", platform: process.platform, version: APP_VERSION };

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
  });
}

function backendCommand(): { cmd: string; args: string[]; cwd: string } {
  const win32 = process.platform === "win32";
  if (app.isPackaged) {
    const exe = path.join(process.resourcesPath, "backend", win32 ? "sqx-backend.exe" : "sqx-backend");
    return { cmd: exe, args: [], cwd: path.dirname(exe) };
  }
  const dir = path.join(ROOT, "backend");
  const venvPython = win32 ? path.join(dir, ".venv", "Scripts", "python.exe") : path.join(dir, ".venv", "bin", "python");
  const python = process.env.SQX_PYTHON || (fs.existsSync(venvPython) ? venvPython : win32 ? "python" : "python3");
  return { cmd: python, args: ["run_server.py"], cwd: dir };
}

function startBackend(port: number, token: string): Promise<void> {
  const { cmd, args, cwd } = backendCommand();
  return new Promise((resolve, reject) => {
    let ready = false;
    const child = spawn(cmd, args, {
      cwd,
      windowsHide: true,
      env: {
        ...process.env,
        SQX_PORT: String(port),
        SQX_API_TOKEN: token,
        SQX_DATA_DIR: app.getPath("userData"),
        PYTHONUNBUFFERED: "1",
        SQX_EXIT_WITH_PARENT: "1",
      },
    });
    backend = child;
    const keep = (b: Buffer) => {
      backendLog = (backendLog + b.toString()).slice(-4000);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.once("error", (err) => reject(new Error(`Could not start "${cmd}": ${err.message}\nRun setup.bat first (it installs the Python backend).`)));
    child.once("exit", (code) => {
      if (quitting) return;
      if (!ready) {
        reject(new Error(`The data service stopped during startup (exit code ${code}).\n\n${backendLog}`));
      } else {
        dialog.showErrorBox(`${APP_NAME} - data service stopped`, backendLog || `Exit code ${code}`);
        app.quit();
      }
    });
    const deadline = Date.now() + 30_000;
    const poll = () => {
      http
        .get({ host: "127.0.0.1", port, path: "/api/health", timeout: 1500 }, (res) => {
          res.resume();
          if (res.statusCode === 200) {
            ready = true;
            resolve();
          } else retry();
        })
        .on("error", retry)
        .on("timeout", function (this: http.ClientRequest) {
          this.destroy();
        });
    };
    const retry = () => {
      if (Date.now() > deadline) reject(new Error(`The data service did not start within 30 seconds.\n\n${backendLog}`));
      else setTimeout(poll, 250);
    };
    poll();
  });
}

function stopBackend(): void {
  const child = backend;
  backend = null;
  if (!child || child.killed || child.pid === undefined) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
  else child.kill("SIGTERM");
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1680,
    height: 980,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#0D1320",
    title: APP_NAME,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once("ready-to-show", () => win?.show());
  win.on("closed", () => (win = null));

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    const ok = DEV_URL ? url.startsWith(DEV_URL) : url.startsWith("file://");
    if (!ok) e.preventDefault();
  });
  if (!app.isPackaged) {
    win.webContents.on("before-input-event", (_e, input) => {
      const toggle = input.key === "F12" || (input.control && input.shift && input.key.toLowerCase() === "i");
      if (input.type === "keyDown" && toggle) win?.webContents.toggleDevTools();
    });
  }
  if (DEV_URL) void win.loadURL(DEV_URL);
  else void win.loadFile(path.join(ROOT, "dist", "index.html"));
}

ipcMain.on("sqx:config", (e) => {
  e.returnValue = config;
});

ipcMain.handle("sqx:save-png", async (_e, dataUrl: unknown, name: unknown) => {
  const prefix = "data:image/png;base64,";
  if (typeof dataUrl !== "string" || !dataUrl.startsWith(prefix) || dataUrl.length > 80_000_000) return null;
  const safe = path.basename(typeof name === "string" && name ? name : "chart.png").replace(/[^\w.\- ]/g, "_");
  const options = {
    title: "Save chart screenshot",
    defaultPath: path.join(app.getPath("pictures"), safe),
    filters: [{ name: "PNG image", extensions: ["png"] }],
  };
  const res = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
  if (res.canceled || !res.filePath) return null;
  await fs.promises.writeFile(res.filePath, Buffer.from(dataUrl.slice(prefix.length), "base64"));
  return res.filePath;
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    try {
      const port = await freePort();
      const token = crypto.randomBytes(24).toString("hex");
      config = { apiBase: `http://127.0.0.1:${port}`, token, platform: process.platform, version: APP_VERSION };
      await startBackend(port, token);
      createWindow();
    } catch (err) {
      stopBackend();
      if (!quitting) dialog.showErrorBox(`${APP_NAME} could not start`, err instanceof Error ? err.message : String(err));
      app.quit();
    }
  });

  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => {
    quitting = true;
    stopBackend();
  });
}
