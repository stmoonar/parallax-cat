import path from "path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  return {
    base: "./", // 重要：Electron 使用文件协议
    server: {
      port: 5173, // 匹配 main.js 中的端口
      host: "0.0.0.0",
    },
    plugins: [react()],
    define: {
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "."),
      },
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
    },
  };
});
