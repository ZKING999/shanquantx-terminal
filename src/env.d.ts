/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SQX_API?: string;
  readonly VITE_SQX_TOKEN?: string;
}

interface Window {
  /** Injected by electron/preload.ts. Undefined when the UI is opened in a plain browser. */
  sqx?: {
    apiBase: string;
    token: string;
    platform: string;
    version: string;
    savePng(dataUrl: string, name: string): Promise<string | null>;
  };
}
