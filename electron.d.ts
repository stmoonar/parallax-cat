// Electron API 类型声明
export interface ElectronAPI {
  moveWindow: (x: number, y: number) => void;
  getWindowPosition: () => Promise<[number, number]>;
  showNotification: (title: string, body: string) => Promise<boolean>;
  setIgnoreMouse: (ignore: boolean) => void;
  fetchApi: (url: string, options: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; data?: unknown; error?: string }>;
  fetchStream: (url: string, options: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; requestId?: string; error?: string }>;
  abortStream: () => void;
  onStreamChunk: (callback: (data: { content: string }) => void) => () => void;
  onStreamDone: (callback: () => void) => () => void;
  onStreamError: (callback: (data: { error: string }) => void) => () => void;
  isElectron: boolean;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};
