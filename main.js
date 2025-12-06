const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  Notification,
  screen,
  nativeImage,
  globalShortcut,
} = require("electron");
const path = require("path");

let mainWindow = null;
let tray = null;
let isPinned = true; // controls always-on-top
let appIcon = null;

// Preload icon as early as possible to avoid default Electron icon flashing
const ICON_PATH = path.join(__dirname, "assets", "icon.png");
const loadAppIcon = () => {
  const img = nativeImage.createFromPath(ICON_PATH);
  return img && !img.isEmpty() ? img : null;
};
appIcon = loadAppIcon();

// 获取图标路径
const getIconPath = () => ICON_PATH;

// 创建主窗口
const createWindow = () => {
  const { width: screenWidth, height: screenHeight } =
    screen.getPrimaryDisplay().workAreaSize;

  // Give a bit more vertical room so the cat and chat are not clipped
  const winWidth = 500;
  const winHeight = 920;
  const margin = 40;

  const iconPath = getIconPath();
  mainWindow = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: Math.max(margin, screenWidth - winWidth - margin),
    y: Math.max(margin, screenHeight - winHeight - margin),
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    show: false, // 初始隐藏，加载完成后显示
    icon: appIcon || iconPath,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // 开发模式加载 Vite 服务器，生产模式加载打包文件
  if (process.env.NODE_ENV === "development") {
    mainWindow.loadURL("http://localhost:5173");
    // 可选：打开开发者工具
    // mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, "dist", "index.html"));
  }

  // 页面加载完成后显示窗口并强制重绘
  mainWindow.webContents.on("did-finish-load", () => {
    setTimeout(() => {
      mainWindow.show();
      mainWindow.setAlwaysOnTop(isPinned, "screen-saver");
      // 强制重绘以修复透明窗口渲染问题
      const [x, y] = mainWindow.getPosition();
      mainWindow.setPosition(x, y);
    }, 100);
  });

  // 防止窗口关闭，改为隐藏
  mainWindow.on("close", (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
};

// 创建系统托盘
const createTray = () => {
  if (tray) {
    tray.destroy();
  }
  const iconPath = getIconPath();
  let trayIcon = nativeImage.createFromPath(iconPath);

  // macOS 菜单栏图标过大时，缩放并使用模板图标以适配明暗模式
  if (process.platform === "darwin") {
    trayIcon = trayIcon.resize({ width: 18, height: 18 });
    trayIcon.setTemplateImage(true);
  }

  tray = new Tray(trayIcon);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show Pet",
      click: () => {
        mainWindow.show();
        mainWindow.focus();
        mainWindow.setAlwaysOnTop(isPinned, "screen-saver");
      },
    },
    {
      label: "Hide Pet",
      click: () => {
        mainWindow.hide();
      },
    },
    {
      label: isPinned ? "Unpin (allow behind)" : "Pin on top",
      click: () => {
        isPinned = !isPinned;
        if (mainWindow) {
          mainWindow.setAlwaysOnTop(isPinned, "screen-saver");
        }
        // rebuild menu to reflect label state
        createTray();
      },
    },
    { type: "separator" },
    {
      label: "Open DevTools",
      click: () => {
        if (mainWindow) {
          mainWindow.webContents.openDevTools({ mode: "detach" });
        }
      },
    },
    { type: "separator" },
    {
      label: "Quit",
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setToolTip("Parallax Cat");
  tray.setContextMenu(contextMenu);

  // 双击托盘图标显示窗口
  tray.on("double-click", () => {
    mainWindow.show();
    mainWindow.focus();
  });
};

// IPC 处理器

// 移动窗口
ipcMain.on("move-window", (_, { x, y }) => {
  if (mainWindow) {
    mainWindow.setPosition(Math.round(x), Math.round(y));
  }
});

// 获取窗口位置
ipcMain.handle("get-window-position", () => {
  if (mainWindow) {
    return mainWindow.getPosition();
  }
  return [0, 0];
});

// 显示系统通知
ipcMain.handle("show-notification", (_, { title, body }) => {
  if (Notification.isSupported()) {
    const icon =
      appIcon && !appIcon.isEmpty()
        ? appIcon
        : nativeImage.createFromPath(getIconPath());
    const notification = new Notification({
      title: title,
      body: body,
      icon,
      silent: false,
    });

    notification.on("click", () => {
      mainWindow.show();
      mainWindow.focus();
    });

    notification.show();
    return true;
  }
  return false;
});

// 设置点击穿透（用于透明区域）
// forward: true 会转发滚轮等事件到下层窗口，我们不希望这样
ipcMain.on("set-ignore-mouse", (_, ignore) => {
  if (mainWindow) {
    // 使用 forward: true 让鼠标移动事件继续触发以检测内容区域
    // 但滚轮事件会被 React 层面的 stopPropagation 阻止
    mainWindow.setIgnoreMouseEvents(ignore, { forward: true });
  }
});

// 代理 API 请求（绕过 CORS）
ipcMain.handle("fetch-api", async (_, { url, options }) => {
  try {
    const response = await fetch(url, {
      method: options.method || "POST",
      headers: options.headers || { "Content-Type": "application/json" },
      body: options.body,
    });

    const data = await response.json();
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    return { ok: false, status: 0, error: error.message };
  }
});

// （已移除浏览器标签读取与页面抓取功能）

// 流式 API 请求（用于聊天）
let streamAbortController = null;

// 使用 on 而不是 handle，这样可以先返回确认再发送数据
ipcMain.on("fetch-stream-start", async (event, { url, options, requestId }) => {
  // 取消之前的请求
  if (streamAbortController) {
    streamAbortController.abort();
  }
  streamAbortController = new AbortController();

  // 先发送确认，让渲染进程准备好监听
  mainWindow.webContents.send("stream-ready", { requestId });

  // 短暂延迟确保监听器已注册
  await new Promise((resolve) => setTimeout(resolve, 10));

  try {
    const response = await fetch(url, {
      method: options.method || "POST",
      headers: options.headers || { "Content-Type": "application/json" },
      body: options.body,
      signal: streamAbortController.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => response.statusText);
      mainWindow.webContents.send("stream-error", {
        error: `API Error ${response.status}: ${errText}`,
      });
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // 处理 SSE 格式：data: {...}\n\n
      // 按双换行分割完整的事件
      const events = buffer.split(/\n\n/);
      buffer = events.pop() || ""; // 保留未完成的事件

      for (const eventBlock of events) {
        const lines = eventBlock.split("\n");
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith("data:")) {
            const jsonStr = trimmed.slice(5).trim();
            if (jsonStr === "[DONE]") {
              continue;
            }
            try {
              const parsed = JSON.parse(jsonStr);
              const delta = parsed.choices?.[0]?.delta?.content || "";
              if (delta) {
                mainWindow.webContents.send("stream-chunk", { content: delta });
              }
            } catch (e) {
              // 忽略解析错误，可能是不完整的 JSON
              console.log("SSE parse error:", e.message, "data:", jsonStr);
            }
          }
        }
      }
    }

    // 处理 buffer 中剩余的数据
    if (buffer.trim()) {
      const lines = buffer.split("\n");
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith("data:")) {
          const jsonStr = trimmed.slice(5).trim();
          if (jsonStr && jsonStr !== "[DONE]") {
            try {
              const parsed = JSON.parse(jsonStr);
              const delta = parsed.choices?.[0]?.delta?.content || "";
              if (delta) {
                mainWindow.webContents.send("stream-chunk", { content: delta });
              }
            } catch (e) {
              // 忽略
            }
          }
        }
      }
    }

    mainWindow.webContents.send("stream-done");
  } catch (error) {
    if (error.name !== "AbortError") {
      mainWindow.webContents.send("stream-error", { error: error.message });
    }
  }
});

ipcMain.on("abort-stream", () => {
  if (streamAbortController) {
    streamAbortController.abort();
    streamAbortController = null;
  }
});

// 应用准备就绪
app.whenReady().then(() => {
  // 确保应用名称与图标一致，便于通知使用
  app.setName("Parallax Cat");

  // 设置 Dock 图标尽早执行，减少默认 Electron 图标闪现
  if (process.platform === "darwin" && appIcon) {
    app.dock.setIcon(appIcon);
  }

  createWindow();
  createTray();

  // 注册全局快捷键打开开发者工具
  globalShortcut.register("F12", () => {
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.openDevTools({ mode: "detach" });
    }
  });
  globalShortcut.register("CommandOrControl+Shift+I", () => {
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.openDevTools({ mode: "detach" });
    }
  });

  // macOS Dock 图标使用自定义 icon（备用）
  if (process.platform === "darwin" && !appIcon) {
    const dockIcon = nativeImage.createFromPath(getIconPath());
    if (!dockIcon.isEmpty()) {
      app.dock.setIcon(dockIcon);
    }
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// macOS 下点击 dock 图标显示窗口
app.on("activate", () => {
  if (mainWindow) {
    mainWindow.show();
    mainWindow.setAlwaysOnTop(isPinned, "screen-saver");
  }
});

// 所有窗口关闭时的处理
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// 应用退出前清理
app.on("before-quit", () => {
  app.isQuitting = true;
  globalShortcut.unregisterAll();
});
