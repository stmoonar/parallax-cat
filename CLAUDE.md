# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

Parallax Cat 是一个基于 Electron + React + TypeScript 开发的桌面宠物应用，具有 AI 聊天、番茄钟、任务管理和提醒功能。

## 开发命令

### 安装依赖
```bash
npm install
```

### 开发模式
```bash
npm run electron:dev
```
这会同时启动 Vite 开发服务器（端口 5173）和 Electron 应用

### 单独启动前端开发服务器
```bash
npm run dev
```

### 构建项目
```bash
npm run build          # 构建 React 应用
npm run electron:build # 构建 Electron 安装包
```

### 其他命令
```bash
npm run preview        # 预览构建后的 Web 应用
npm run electron:start # 直接启动 Electron（需要先构建）
```

## 架构说明

### 技术栈
- **前端框架**: React 19 + TypeScript + Vite
- **桌面应用**: Electron 33
- **动画**: Framer Motion
- **UI**: Tailwind CSS (通过 CDN 引入)
- **图标**: Lucide React
- **状态管理**: React Hooks + LocalStorage
- **AI 集成**: Google Generative AI SDK

### 核心模块

#### 1. 主进程 (main.js)
- 创建透明无边框窗口
- 系统托盘管理
- IPC 通信处理
- 窗口拖拽和点击穿透
- 流式 API 请求代理
- 系统通知

#### 2. 渲染进程 (App.tsx)
- 主要的 React 应用组件
- 状态管理（聊天、番茄钟、任务、提醒）
- UI 交互逻辑
- 文件拖拽处理

#### 3. 服务层 (services/)
- `llmService.ts`: LLM API 调用、流式响应处理、思考内容解析

#### 4. 组件 (components/)
- `PixelCat.tsx`: 像素猫动画组件
- `ChatBubble.tsx`: 聊天气泡组件

#### 5. 自定义 Hooks (hooks/)
- `useChatLayout.ts`: 聊天窗口布局管理
- `usePomodoro.ts`: 番茄钟功能逻辑
- `useReminders.ts`: 提醒功能逻辑
- `useWindowDrag.ts`: 窗口拖拽功能
- 其他专用 hooks

#### 6. 常量配置 (constants/)
- `defaults.ts`: 默认设置、系统提示词、存储键值
- `catPhrases.ts`: 猫咪反应短语

### 关键特性

#### 1. 窗口管理
- 透明窗口，支持点击穿透
- 可拖拽移动
- 始终置顶选项
- 系统托盘集成

#### 2. AI 聊天功能
- 流式响应显示
- 支持思考过程展示（可在设置中关闭）
- 上下文感知（集成番茄钟和任务状态）
- 提醒设置支持（自然语言解析）

#### 3. 番茄钟
- 自定义时长设置
- 暂停/恢复功能
- 循环计数
- 完成提醒

#### 4. 数据持久化
- 使用 LocalStorage 存储设置、聊天历史、任务等
- 支持设置迁移和版本升级

## 开发注意事项

### 1. 端口配置
- Vite 开发服务器默认使用 5173 端口
- 如需修改，需同时更新 `vite.config.ts` 和 `main.js`

### 2. 环境变量
- 开发环境通过 `NODE_ENV=development` 区分
- 生产环境加载本地构建文件

### 3. Electron 安全配置
- 禁用 Node.js 集成
- 使用 contextIsolation
- 通过 preload.js 暴露 API

### 4. 构建输出
- React 应用构建到 `dist/` 目录
- Electron 安装包输出到 `dist-electron/` 目录

### 5. 调试
- 按 F12 或 Ctrl+Shift+I 打开开发者工具
- 支持热重载（开发模式）

## 常见问题

### 1. 窗口拖拽不响应
检查 `set-ignore-mouse` IPC 调用是否正确设置点击穿透

### 2. API 请求失败
确认 API 端点配置正确，检查 CORS 和代理设置

### 3. 构建失败
确保所有依赖已安装，清理 `node_modules` 重新安装

### 4. 图标显示问题
检查 `assets/icon.png` 是否存在，支持 PNG 格式

## 项目结构

```
parallax-cat/
├── components/          # React 组件
├── constants/          # 配置常量
├── hooks/              # 自定义 Hooks
├── services/           # 业务逻辑服务
├── assets/             # 静态资源（图标等）
├── App.tsx             # 主应用组件
├── index.tsx           # React 入口
├── main.js             # Electron 主进程
├── preload.js          # Electron 预加载脚本
├── electron.d.ts       # Electron 类型定义
└── types.ts            # TypeScript 类型定义
```