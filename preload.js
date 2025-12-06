const { contextBridge, ipcRenderer } = require("electron");

// 暴露安全的 API 给渲染进程
contextBridge.exposeInMainWorld("electronAPI", {
  // 移动窗口
  moveWindow: (x, y) => {
    ipcRenderer.send("move-window", { x, y });
  },

  // 获取窗口位置
  getWindowPosition: () => {
    return ipcRenderer.invoke("get-window-position");
  },

  // 显示系统通知
  showNotification: (title, body) => {
    return ipcRenderer.invoke("show-notification", { title, body });
  },

  // 设置鼠标穿透
  setIgnoreMouse: (ignore) => {
    ipcRenderer.send("set-ignore-mouse", ignore);
  },

  // 代理 API 请求（绕过 CORS）
  fetchApi: (url, options) => {
    return ipcRenderer.invoke("fetch-api", { url, options });
  },

  // 流式 API 请求（返回 Promise，在 stream-ready 时 resolve）
  fetchStream: (url, options) => {
    return new Promise((resolve) => {
      const requestId = Date.now().toString();

      const readyHandler = (_, data) => {
        if (data.requestId === requestId) {
          ipcRenderer.removeListener("stream-ready", readyHandler);
          resolve({ ok: true, requestId });
        }
      };

      ipcRenderer.on("stream-ready", readyHandler);
      ipcRenderer.send("fetch-stream-start", { url, options, requestId });
    });
  },

  // 取消流式请求
  abortStream: () => {
    ipcRenderer.send("abort-stream");
  },

  // 监听流式数据
  onStreamChunk: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on("stream-chunk", handler);
    return () => ipcRenderer.removeListener("stream-chunk", handler);
  },

  // 监听流式完成
  onStreamDone: (callback) => {
    const handler = () => callback();
    ipcRenderer.on("stream-done", handler);
    return () => ipcRenderer.removeListener("stream-done", handler);
  },

  // 监听流式错误
  onStreamError: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on("stream-error", handler);
    return () => ipcRenderer.removeListener("stream-error", handler);
  },

  // 检查是否在 Electron 环境中
  isElectron: true,
});
