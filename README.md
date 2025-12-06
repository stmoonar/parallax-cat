# 🐱 Parallax Cat

A cute pixel art desktop companion that lives on your screen! Parallax Cat combines the charm of a virtual pet with AI-powered chat, Pomodoro timer, task management, and smart reminders.

![demo](./images/demo1.png)

## ✨ Features

### 🎨 Interactive Pixel Pet
- **Draggable companion** - Position your cat anywhere on screen
- **Animated states** - Idle, walking, and emotive reactions
- **Speech bubbles** - Your cat reacts to your actions with personality
- **Always-on-top** - Stays visible while you work

### 💬 AI Chat Assistant
- **Streaming responses** - Real-time conversation with thinking indicators
- **Context-aware** - Remembers conversation history
- **Smart system prompts** - Optimized for helpful, concise responses
- **Multi-language support** - Understands natural language in any language

### 🍅 Pomodoro Timer
- **Focus sessions** - Customizable work/break durations
- **Visual countdown** - Always visible timer display
- **Cycle tracking** - Monitor completed sessions
- **Auto breaks** - Short breaks and long breaks after cycles

### ✅ Today's Goals
- **Quick task entry** - Add goals with one click
- **Progress tracking** - See completed vs total tasks
- **Daily reset** - Fresh start each day
- **Persistent storage** - Tasks saved locally

### ⏰ Smart Reminders
- **Natural language parsing** - "remind me in 30 minutes" or "明天下午3点"
- **AI-assisted time parsing** - Handles complex time expressions
- **System notifications** - Desktop alerts when reminders trigger
- **Flexible formats** - Supports multiple reminder syntaxes

### ⚙️ Customization
- **API endpoint configuration** - Use your own LLM backend served by parallax
- **System prompt editing** - Customize AI personality
- **Thinking mode toggle** - Show/hide AI reasoning process
- **Pomodoro duration settings** - Adjust timer lengths

## 🚀 Getting Started

### Prerequisites
- **Node.js** (v18 or higher recommended)
- **LLM API** - See [parallax](https://github.com/GradientHQ/parallax)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/stmoonar/pixel-cat-companion.git
   cd pixel-cat-companion
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Run in development mode**
   ```bash
   npm run electron:dev
   ```

### Configuration

On first launch, open Settings (⚙️ icon) and configure:
- **API Endpoint** - Your LLM API URL (e.g., `http://localhost:3001/v1/chat/completions`)
- **System Prompt** - Customize the AI's personality and behavior
- **Pomodoro Durations** - Set your preferred work/break intervals

## 🎮 Usage

### Chat with Parallax
- Click the cat to open the chat window
- Type your message and press Enter
- View AI thinking process (toggle in settings)
- Chat history persists across sessions

### Set Reminders
Use natural language in your chat:
```
Remind me to take a break in 30 minutes
[[REMINDER|Check email|10 minutes]]
提醒我明天下午3点开会
```

### Manage Tasks
- Expand "Today's Goals" panel
- Type task name and click "Add"
- Check off completed tasks
- Reset at the start of a new day

### Use Pomodoro
- Expand "Pomodoro" panel
- Click "Start" to begin focus session
- Pause/Resume as needed
- Track cycles and completed sessions

## 🏗️ Architecture

### Tech Stack
- **React 19** - UI framework with hooks
- **TypeScript** - Type-safe development
- **Vite** - Fast build tool and dev server
- **Electron** - Desktop application wrapper
- **Framer Motion** - Smooth animations
- **LocalStorage** - Client-side persistence

### Project Structure
```
pixel-cat-companion/
├── components/          # React components
│   ├── PixelCat.tsx    # Main cat sprite
│   └── ChatBubble.tsx  # Speech bubble UI
├── constants/          # Configuration
│   ├── defaults.ts     # Default settings & prompts
│   └── catPhrases.ts   # Reaction phrases
├── hooks/              # Custom React hooks
│   ├── useChatLayout.ts
│   ├── usePomodoro.ts
│   └── useReminders.ts
├── services/           # Business logic
│   └── llmService.ts   # LLM API integration
├── App.tsx             # Main application
└── main.js             # Electron main process
```

## 🤝 Contributing

Contributions are welcome! This is built by vibe coding in 2 days, there are many bugs it didn't catch. Please feel free to submit a Pull Request.

## 📝 License

MIT License - feel free to use this project for personal or commercial purposes.
