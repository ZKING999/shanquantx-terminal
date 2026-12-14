import { contextBridge, ipcRenderer } from "electron";

const config = ipcRenderer.sendSync("sqx:config") as {
  apiBase: string;
  token: string;
  platform: string;
  version: string;
};

contextBridge.exposeInMainWorld("sqx", {
  ...config,
  savePng: (dataUrl: string, name: string): Promise<string | null> => ipcRenderer.invoke("sqx:save-png", dataUrl, name),
});
