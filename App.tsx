import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Send,
  X,
  Trash2,
  Settings,
  Save,
  Loader2,
  RotateCcw,
  Clock,
  Bell,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import PixelCat from "./components/PixelCat";
import ChatBubble from "./components/ChatBubble";
import {
  CatState,
  Message,
  AppSettings,
  PomodoroPhase,
  PomodoroConfig,
  PomodoroState,
  LearningTask,
  LearningTasksState,
  Reminder,
} from "./types";
import { llmService } from "./services/llmService";
import { soundService } from "./services/soundService";
import { useChatLayout } from "./hooks/useChatLayout";

import {
  DEFAULT_SETTINGS,
  DEFAULT_POMODORO,
  DEFAULT_TASKS,
  STORAGE_KEYS,
  isElectron,
  DEFAULT_SYSTEM_PROMPT,
} from "./constants/defaults";

const App: React.FC = () => {
  // --- State ---
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "model",
      text: "Meow! Drag me around! Click me to chat!",
      timestamp: Date.now(),
    },
  ]);
  const [inputValue, setInputValue] = useState("");
  const [catState, setCatState] = useState<CatState>(CatState.IDLE);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);

  // Settings State
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [pomodoro, setPomodoro] = useState<PomodoroState>(DEFAULT_POMODORO);
  const [learningTasks, setLearningTasks] =
    useState<LearningTasksState>(DEFAULT_TASKS);
  const [pomoRemaining, setPomoRemaining] = useState<number | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const reminderTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const [isPomodoroCollapsed, setIsPomodoroCollapsed] = useState(true);
  const [isTasksCollapsed, setIsTasksCollapsed] = useState(true);

  const tasksDone = learningTasks.tasks.filter((t) => t.done).length;
  const tasksTotal = learningTasks.tasks.length;

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const catContainerRef = useRef<HTMLDivElement>(null);
  const chatWindowRef = useRef<HTMLDivElement>(null);
  const streamTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageIdCounter = useRef(0);
  const genMsgId = () => `msg-${Date.now()}-${messageIdCounter.current++}`;

  // Electron 窗口拖拽状态
  const [isDragging, setIsDragging] = useState(false);
  const dragStartPos = useRef({ x: 0, y: 0 });
  const windowStartPos = useRef({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const moveRaf = useRef<number | null>(null);
  const lastDelta = useRef({ x: 0, y: 0 });
  const dropNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dropNotice, setDropNotice] = useState<string | null>(null);

  // Speech bubble state for cat interactions
  const [speechBubble, setSpeechBubble] = useState<string | null>(null);
  const speechBubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastInteractionTime = useRef<number>(Date.now());
  const lastIdleCheckTime = useRef<number>(0);

  // Load Settings from LocalStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.settings);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // 迁移：默认禁用思考；首次或未迁移时强制为 true
        const migrated = {
          ...DEFAULT_SETTINGS,
          ...parsed,
        };
        let needsSave = false;
        if (!parsed._v2_disableThinkingDefaulted) {
          migrated.disableThinking = true;
          migrated._v2_disableThinkingDefaulted = true;
          needsSave = true;
        }
        // Prompt 升级迁移：如果用户未确认新版提示词，则用新版覆盖
        if (!parsed._v3_promptDec2025) {
          migrated.systemPrompt = DEFAULT_SETTINGS.systemPrompt;
          migrated._v3_promptDec2025 = true;
          needsSave = true;
        }
        if (needsSave) {
          localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(migrated));
        }
        setSettings(migrated);
      } catch (e) {
        console.error("Failed to parse settings", e);
      }
    }

    // Load pomodoro CONFIG only (not runtime state like phase, remaining, etc.)
    // Runtime state always starts fresh - this is intentional per user request
    const savedPomoConfig = localStorage.getItem(STORAGE_KEYS.pomodoroConfig);
    if (savedPomoConfig) {
      try {
        const config: Partial<PomodoroConfig> = JSON.parse(savedPomoConfig);
        setPomodoro({
          ...DEFAULT_POMODORO, // Runtime state uses defaults
          focusDuration: config.focusDuration ?? DEFAULT_POMODORO.focusDuration,
          shortBreakDuration:
            config.shortBreakDuration ?? DEFAULT_POMODORO.shortBreakDuration,
          longBreakDuration:
            config.longBreakDuration ?? DEFAULT_POMODORO.longBreakDuration,
          cyclesUntilLong:
            config.cyclesUntilLong ?? DEFAULT_POMODORO.cyclesUntilLong,
        });
      } catch (e) {
        console.error("Failed to parse pomodoro config", e);
      }
    }
    // Also clean up old storage key if exists (migration)
    localStorage.removeItem("parallaxCatPomodoro");

    // Load learning tasks with date-based reset
    const savedTasks = localStorage.getItem(STORAGE_KEYS.tasks);
    if (savedTasks) {
      try {
        const parsed: LearningTasksState = JSON.parse(savedTasks);
        const today = new Date().toISOString().slice(0, 10);
        if (parsed.date === today) {
          setLearningTasks({ ...DEFAULT_TASKS, ...parsed });
        } else {
          setLearningTasks({ ...DEFAULT_TASKS, date: today });
          localStorage.setItem(
            STORAGE_KEYS.tasks,
            JSON.stringify({ ...DEFAULT_TASKS, date: today })
          );
        }
      } catch (e) {
        console.error("Failed to parse tasks", e);
      }
    }

    // Load and restore pending reminders
    const savedReminders = localStorage.getItem(STORAGE_KEYS.reminders);
    if (savedReminders) {
      try {
        const parsed: Reminder[] = JSON.parse(savedReminders);
        const now = Date.now();
        // Filter out expired reminders and reschedule valid ones
        const validReminders = parsed.filter((r) => r.triggerAt > now);
        setReminders(validReminders);
        // Reschedule timers for valid reminders
        validReminders.forEach((r) => {
          const delay = r.triggerAt - now;
          const timerId = setTimeout(() => {
            triggerReminder(r.id, r.task);
          }, delay);
          reminderTimersRef.current.set(r.id, timerId);
        });
        // Update storage with only valid reminders
        localStorage.setItem(
          STORAGE_KEYS.reminders,
          JSON.stringify(validReminders)
        );
      } catch (e) {
        console.error("Failed to parse reminders", e);
      }
    }
  }, []);

  // 连接点与位置逻辑
  // 初始化窗口位置（保持拖拽可用）
  useEffect(() => {
    if (!isElectron) return;
    window.electronAPI.getWindowPosition().then(([x, y]) => {
      windowStartPos.current = { x, y };
    });
  }, []);

  // Save Settings to LocalStorage
  const saveSettings = (newSettings: AppSettings) => {
    const toSave = {
      ...newSettings,
      _v2_disableThinkingDefaulted: true,
      _v3_promptDec2025: true,
    };
    setSettings(toSave);
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(toSave));
    setIsSettingsOpen(false); // Switch back to chat

    // Reset chat history when settings change to avoid context mismatch
    llmService.clearHistory();
    setMessages((prev) => [
      ...prev,
      {
        id: genMsgId(),
        role: "model",
        text: "Meow! Settings updated. I have a new brain now!",
        timestamp: Date.now(),
      },
    ]);
  };

  // Auto-scroll to bottom of chat
  useEffect(() => {
    if (isChatOpen && !isSettingsOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isChatOpen, isSettingsOpen]);

  // Handle cat state timeouts (revert to idle)
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    if (catState !== CatState.IDLE && catState !== CatState.SLEEPING) {
      timeout = setTimeout(() => {
        setCatState(CatState.IDLE);
      }, catState === CatState.ALERT ? 2000 : 3000); // ALERT 状态持续2秒
    }
    return () => clearTimeout(timeout);
  }, [catState]);

  // Helper to show speech bubble with auto-dismiss
  const showSpeechBubble = useCallback(
    (text: string, duration = 2500) => {
      // Don't show if cat is in a state that has its own emote or empty text
      if (
        catState === CatState.THINKING ||
        catState === CatState.SURPRISED ||
        catState === CatState.ALERT ||
        !text
      ) {
        return;
      }

      if (speechBubbleTimer.current) {
        clearTimeout(speechBubbleTimer.current);
      }
      setSpeechBubble(text);
      speechBubbleTimer.current = setTimeout(() => {
        setSpeechBubble(null);
      }, duration);
    },
    [catState]
  );

  // Generate AI-powered speech for the cat based on action context
  const generateAISpeech = useCallback(
    async (actionContext: string, duration = 3000) => {
      // Don't generate if cat is in a state that has its own emote
      if (catState === CatState.THINKING || catState === CatState.SURPRISED) {
        return;
      }

      try {
        const speech = await llmService.generateQuickSpeech(
          actionContext,
          settings
        );
        if (speech) {
          showSpeechBubble(speech, duration);
        }
      } catch (error) {
        console.error("Failed to generate cat speech:", error);
      }
    },
    [catState, settings, showSpeechBubble]
  );

  // Track user interactions to reset idle timer
  const markInteraction = useCallback(() => {
    lastInteractionTime.current = Date.now();
  }, []);

  // Idle chatter detection - triggered by mouse movement with randomness
  useEffect(() => {
    const IDLE_THRESHOLD = 45000; // 45 seconds before considered idle
    const CHECK_COOLDOWN = 8000; // Don't check more than once per 8 seconds
    const CHATTER_CHANCE = 0.12; // 12% chance to speak when idle

    const handleMouseMove = () => {
      const now = Date.now();

      // Cooldown between checks
      if (now - lastIdleCheckTime.current < CHECK_COOLDOWN) {
        return;
      }
      lastIdleCheckTime.current = now;

      // Only trigger if cat is idle and no bubble showing
      if (catState !== CatState.IDLE || speechBubble) {
        return;
      }

      // Check if enough idle time has passed
      const idleTime = now - lastInteractionTime.current;
      if (idleTime < IDLE_THRESHOLD) {
        return;
      }

      // Random chance to speak - use AI
      if (Math.random() < CHATTER_CHANCE) {
        generateAISpeech(
          "The cat is bored and wants attention from the user",
          3500
        );
        // Reset interaction time so we don't spam
        lastInteractionTime.current = now;
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, [catState, speechBubble, generateAISpeech]);

  // Trigger a reminder - called when timer fires
  const triggerReminder = useCallback((id: string, task: string) => {
    setCatState(CatState.ALERT);
    soundService.playNotificationSound();
    // setIsChatOpen(true); // Don't auto-open chat as per user request (Dec 2025)

    // 使用 Electron 系统通知 (sound handled by system)
    if (window.electronAPI) {
      window.electronAPI.showNotification(
        "⏰ Parallax Cat 提醒",
        `MRRP! ${task}!`
      );
    }

    const reminderMsg: Message = {
      id: genMsgId(),
      role: "model",
      text: `⏰ MRRP! REMINDER: ${task}!`,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, reminderMsg]);

    // Remove from state and storage
    setReminders((prev) => {
      const updated = prev.filter((r) => r.id !== id);
      localStorage.setItem(STORAGE_KEYS.reminders, JSON.stringify(updated));
      return updated;
    });
    reminderTimersRef.current.delete(id);
  }, []);

  // Handler for setting reminders - 使用系统通知
  const handleReminder = useCallback(
    (task: string, delaySeconds: number) => {
      const id = Date.now().toString();
      const triggerAt = Date.now() + delaySeconds * 1000;

      const timerId = setTimeout(() => {
        triggerReminder(id, task);
      }, delaySeconds * 1000);

      reminderTimersRef.current.set(id, timerId);

      const newReminder: Reminder = { id, task, triggerAt };
      setReminders((prev) => {
        const updated = [...prev, newReminder];
        localStorage.setItem(STORAGE_KEYS.reminders, JSON.stringify(updated));
        return updated;
      });
    },
    [triggerReminder]
  );

  // Delete a reminder
  const deleteReminder = useCallback((id: string) => {
    const timerId = reminderTimersRef.current.get(id);
    if (timerId) {
      clearTimeout(timerId);
      reminderTimersRef.current.delete(id);
    }
    setReminders((prev) => {
      const updated = prev.filter((r) => r.id !== id);
      localStorage.setItem(STORAGE_KEYS.reminders, JSON.stringify(updated));
      return updated;
    });
  }, []);

  const handleClearChat = () => {
    llmService.clearHistory();
    setMessages([
      {
        id: "reset",
        role: "model",
        text: "Purr... I've forgotten everything. Fresh start!",
        timestamp: Date.now(),
      },
    ]);
    setCatState(CatState.HAPPY);
  };

  // Save only pomodoro CONFIG (duration settings), not runtime state
  // This prevents stale closures from overwriting user settings
  const persistPomodoroConfig = useCallback((config: PomodoroConfig) => {
    setPomodoro((prev) => ({ ...prev, ...config }));
    localStorage.setItem(STORAGE_KEYS.pomodoroConfig, JSON.stringify(config));
  }, []);

  const persistTasks = useCallback((state: LearningTasksState) => {
    setLearningTasks(state);
    localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(state));
  }, []);

  const formatTime = (sec: number | null) => {
    if (sec === null || Number.isNaN(sec)) return "--:--";
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, "0");
    const s = Math.floor(sec % 60)
      .toString()
      .padStart(2, "0");
    return `${m}:${s}`;
  };

  const getDurationForPhase = useCallback(
    (phase: PomodoroPhase, state: PomodoroState = pomodoro) => {
      if (phase === "focus") return state.focusDuration;
      if (phase === "shortBreak") return state.shortBreakDuration;
      if (phase === "longBreak") return state.longBreakDuration;
      return 0;
    },
    [pomodoro]
  );

  const startPomodoroPhase = useCallback(
    (
      phase: "focus" | "shortBreak" | "longBreak",
      remainingOverride?: number
    ) => {
      const duration = remainingOverride ?? getDurationForPhase(phase);
      const next: PomodoroState = {
        ...pomodoro,
        phase,
        startedAt: Date.now(),
        remaining: remainingOverride,
        targetPhase: undefined,
      };
      setPomodoro(next); // Only update state, don't persist to localStorage

      // Set cat mood for phase
      if (phase === "focus") {
        setCatState(CatState.THINKING);
        // Show speech after a short delay so it doesn't conflict with THINKING emote
        setTimeout(() => {
          generateAISpeech(
            "User started a focus/pomodoro session to concentrate on work"
          );
        }, 500);
      } else {
        setCatState(CatState.HAPPY);
        generateAISpeech("User is starting a break after working hard");
      }
      markInteraction();

      // Optimistically set initial remaining
      setPomoRemaining(duration);
    },
    [getDurationForPhase, pomodoro, markInteraction, showSpeechBubble]
  );

  const pausePomodoro = useCallback(() => {
    if (
      !pomodoro.startedAt ||
      pomodoro.phase === "paused" ||
      pomodoro.phase === "idle"
    )
      return;
    const elapsedSec = Math.max(
      0,
      Math.floor((Date.now() - pomodoro.startedAt) / 1000)
    );
    const duration = getDurationForPhase(pomodoro.phase as PomodoroPhase);
    const remaining = Math.max(0, duration - elapsedSec);
    const next: PomodoroState = {
      ...pomodoro,
      phase: "paused",
      startedAt: undefined,
      remaining,
      targetPhase: pomodoro.phase,
    };
    setPomodoro(next); // Only update state, don't persist to localStorage
    setPomoRemaining(remaining);
    markInteraction();
    generateAISpeech("User paused their pomodoro timer");
  }, [getDurationForPhase, pomodoro, markInteraction, showSpeechBubble]);

  const resetPomodoro = useCallback(() => {
    const next: PomodoroState = {
      ...DEFAULT_POMODORO,
      focusDuration: pomodoro.focusDuration,
      shortBreakDuration: pomodoro.shortBreakDuration,
      longBreakDuration: pomodoro.longBreakDuration,
      cyclesUntilLong: pomodoro.cyclesUntilLong,
    };
    setPomodoro(next); // Only update state, don't persist to localStorage
    setPomoRemaining(null);
    setCatState(CatState.IDLE);
  }, [pomodoro]);

  const resumePomodoro = useCallback(() => {
    if (pomodoro.phase !== "paused" || !pomodoro.targetPhase) return;
    markInteraction();
    generateAISpeech("User resumed their paused pomodoro timer");
    startPomodoroPhase(
      pomodoro.targetPhase as "focus" | "shortBreak" | "longBreak",
      pomodoro.remaining
    );
  }, [pomodoro, startPomodoroPhase, markInteraction, showSpeechBubble]);

  const addLearningTask = useCallback(() => {
    if (!newTaskTitle.trim()) return;
    const today = new Date().toISOString().slice(0, 10);
    const next: LearningTasksState = {
      date: learningTasks.date || today,
      tasks: [
        ...learningTasks.tasks,
        { id: Date.now().toString(), title: newTaskTitle.trim(), done: false },
      ],
    };
    persistTasks(next);
    setNewTaskTitle("");
    markInteraction();
    generateAISpeech(
      `User added a new task to their to-do list: "${newTaskTitle.trim()}"`
    );
  }, [
    learningTasks,
    newTaskTitle,
    persistTasks,
    markInteraction,
    showSpeechBubble,
  ]);

  const toggleLearningTask = useCallback(
    (id: string) => {
      const today = new Date().toISOString().slice(0, 10);
      const task = learningTasks.tasks.find((t) => t.id === id);
      const wasNotDone = task && !task.done;

      const next: LearningTasksState = {
        date: learningTasks.date || today,
        tasks: learningTasks.tasks.map((t) =>
          t.id === id ? { ...t, done: !t.done } : t
        ),
      };
      persistTasks(next);

      // Show speech when completing a task (not when unchecking)
      if (wasNotDone) {
        markInteraction();
        generateAISpeech(
          `User just completed/finished a task: "${task?.title}"`
        );
      }
    },
    [learningTasks, persistTasks, markInteraction, generateAISpeech]
  );

  const resetLearningTasks = useCallback(() => {
    const today = new Date().toISOString().slice(0, 10);
    const next: LearningTasksState = { ...DEFAULT_TASKS, date: today };
    persistTasks(next);
    setNewTaskTitle("");
  }, [persistTasks]);

  const handlePhaseCompletion = useCallback(
    (phase: PomodoroPhase) => {
      if (phase === "focus") {
        const nextCycle = pomodoro.currentCycle + 1;
        const useLong = nextCycle >= pomodoro.cyclesUntilLong;
        const next: PomodoroState = {
          ...pomodoro,
          phase: useLong ? "longBreak" : "shortBreak",
          currentCycle: useLong ? 0 : nextCycle,
          completedSessions: pomodoro.completedSessions + 1,
          startedAt: Date.now(),
          remaining: undefined,
          targetPhase: undefined,
        };
        setPomodoro(next); // Only update state, don't persist to localStorage
        setCatState(CatState.ALERT);
        soundService.playNotificationSound();
        // Show speech after surprised emote fades
        setTimeout(() => {
          generateAISpeech(
            "User just completed a pomodoro focus session - congratulate them!",
            3500
          );
        }, 800);
        setMessages((prev) => [
          ...prev,
          {
            id: genMsgId(),
            role: "model",
            text: "Focus session done! What did you learn?",
            timestamp: Date.now(),
          },
        ]);
        setPomoRemaining(getDurationForPhase(next.phase, next));
        if (window.electronAPI) {
          window.electronAPI.showNotification(
            "Pomodoro",
            "Focus session complete!"
          );
        }
      } else if (phase === "shortBreak" || phase === "longBreak") {
        const next: PomodoroState = {
          ...pomodoro,
          phase: "focus",
          startedAt: Date.now(),
          remaining: undefined,
          targetPhase: undefined,
        };
        setPomodoro(next); // Only update state, don't persist to localStorage
        setCatState(CatState.THINKING);
        soundService.playNotificationSound();
        // Show speech after a delay so it doesn't conflict with THINKING emote
        setTimeout(() => {
          generateAISpeech("Break ended, starting a new focus session");
        }, 500);
        setPomoRemaining(getDurationForPhase("focus", next));
      }
    },
    [getDurationForPhase, pomodoro, setMessages, showSpeechBubble]
  );

  // Pomodoro ticker
  useEffect(() => {
    const activePhases: PomodoroPhase[] = ["focus", "shortBreak", "longBreak"];
    if (!activePhases.includes(pomodoro.phase)) {
      setPomoRemaining(pomodoro.remaining ?? null);
      return;
    }

    const duration = getDurationForPhase(pomodoro.phase);
    const computeRemaining = () => {
      if (!pomodoro.startedAt) return duration;
      const elapsed = Math.max(
        0,
        Math.floor((Date.now() - pomodoro.startedAt) / 1000)
      );
      const base = pomodoro.remaining ?? duration;
      return Math.max(0, base - elapsed);
    };

    setPomoRemaining(computeRemaining());

    const id = setInterval(() => {
      const remaining = computeRemaining();
      if (remaining <= 0) {
        clearInterval(id);
        handlePhaseCompletion(pomodoro.phase);
      } else {
        setPomoRemaining(remaining);
      }
    }, 1000);

    return () => clearInterval(id);
  }, [
    getDurationForPhase,
    handlePhaseCompletion,
    pomodoro.phase,
    pomodoro.startedAt,
  ]);

  // 流式消息状态
  const [streamingMessage, setStreamingMessage] = useState<{
    thinking: string;
    content: string;
    isThinking: boolean;
  } | null>(null);

  // 将模型输出中的动作标记转化为动画与替换文本
  const applyInlineActions = useCallback((rawText: string) => {
    let text = rawText;
    const actions: Array<"heart"> = [];

    if (/\[heart\]/i.test(text)) {
      actions.push("heart");
      text = text.replace(/\[heart\]/gi, "❤️").trim();
    }

    return { text, actions };
  }, []);

  const buildStudyContext = useCallback(() => {
    const taskLines = learningTasks.tasks
      .slice(0, 5)
      .map((t) => `- [${t.done ? "x" : " "}] ${t.title}`)
      .join("\n");
    const tasksSection = learningTasks.tasks.length
      ? `Tasks (${tasksDone}/${tasksTotal} done):\n${taskLines}${
          learningTasks.tasks.length > 5 ? "\n...(more)" : ""
        }`
      : "Tasks: none yet.";

    const activePhases: PomodoroPhase[] = ["focus", "shortBreak", "longBreak"];
    const remaining = activePhases.includes(pomodoro.phase)
      ? pomoRemaining ?? getDurationForPhase(pomodoro.phase, pomodoro)
      : null;
    const phaseLabel =
      pomodoro.phase === "focus"
        ? "focus"
        : pomodoro.phase === "shortBreak"
        ? "short break"
        : pomodoro.phase === "longBreak"
        ? "long break"
        : pomodoro.phase === "paused"
        ? "paused"
        : "idle";

    const pomoSection = `Pomodoro: ${phaseLabel}${
      remaining !== null && remaining !== undefined
        ? ` (${formatTime(remaining)} left)`
        : ""
    }`;

    return `StudyContext:\n${tasksSection}\n${pomoSection}`;
  }, [
    learningTasks.tasks,
    tasksDone,
    tasksTotal,
    pomodoro,
    pomoRemaining,
    getDurationForPhase,
    formatTime,
  ]);

  const handleSendMessage = useCallback(
    async (
      text: string,
      options?: {
        displayText?: string;
        force?: boolean;
      }
    ) => {
      if (!text.trim()) return;
      if (streamingMessage && !options?.force) return;

      const userMsg: Message = {
        id: genMsgId(),
        role: "user",
        text: options?.displayText ?? text,
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, userMsg]);
      setInputValue("");
      setCatState(CatState.THINKING);
      setStreamingMessage({ thinking: "", content: "", isThinking: false });

      if (streamTimeoutRef.current) clearTimeout(streamTimeoutRef.current);
      streamTimeoutRef.current = setTimeout(() => {
        llmService.abortStream();
        setStreamingMessage(null);
        setCatState(CatState.SURPRISED);
        setMessages((prev) => [
          ...prev,
          {
            id: genMsgId(),
            role: "model",
            text: "Connection timed out. Please retry.",
            timestamp: Date.now(),
          },
        ]);
      }, 20000);

      const messageId = genMsgId();

      const studyContext = buildStudyContext();
      const messageWithContext = studyContext
        ? `${text}\n\n${studyContext}`
        : text;

      llmService.sendMessageStream(messageWithContext, settings, {
        onThinkingStart: () => {
          setStreamingMessage((prev) =>
            prev
              ? { ...prev, isThinking: true }
              : { thinking: "", content: "", isThinking: true }
          );
        },
        onThinkingUpdate: (thinking) => {
          setStreamingMessage((prev) =>
            prev
              ? { ...prev, thinking }
              : { thinking, content: "", isThinking: true }
          );
        },
        onThinkingEnd: () => {
          setStreamingMessage((prev) =>
            prev ? { ...prev, isThinking: false } : null
          );
          setCatState(CatState.TALKING);
        },
        onContentUpdate: (content) => {
          setStreamingMessage((prev) =>
            prev
              ? { ...prev, content }
              : { thinking: "", content, isThinking: false }
          );
          setCatState(CatState.TALKING);
        },
        onComplete: (response) => {
          if (streamTimeoutRef.current) clearTimeout(streamTimeoutRef.current);
          setStreamingMessage(null);
          const { text: cleanedText, actions } = applyInlineActions(
            response.text
          );

          const modelMsg: Message = {
            id: messageId,
            role: "model",
            text: cleanedText,
            thinking: response.thinking,
            timestamp: Date.now(),
          };
          setMessages((prev) => [...prev, modelMsg]);

          // 动作：爱心
          if (actions.includes("heart")) {
            setCatState(CatState.HAPPY);
          }

          if (response.reminder) {
            handleReminder(
              response.reminder.task,
              response.reminder.delaySeconds
            );
          }

          const idleDelay = Math.min(cleanedText.length * 50, 4000);
          const actionDelay = actions.length ? 2000 : 0;
          setTimeout(() => {
            setCatState(CatState.IDLE);
          }, Math.max(idleDelay, actionDelay));
        },
        onError: (error) => {
          if (streamTimeoutRef.current) clearTimeout(streamTimeoutRef.current);
          setStreamingMessage(null);
          setCatState(CatState.SURPRISED);
          setMessages((prev) => [
            ...prev,
            {
              id: genMsgId(),
              role: "model",
              text: `Hiss! ${error}`,
              timestamp: Date.now(),
            },
          ]);
        },
      });
    },
    [settings, applyInlineActions, streamingMessage, buildStudyContext]
  );

  // 停止当前流式输出
  const handleStopStreaming = useCallback(() => {
    llmService.abortStream();
    if (streamTimeoutRef.current) clearTimeout(streamTimeoutRef.current);
    setStreamingMessage(null);
    setCatState(CatState.IDLE);
    setMessages((prev) => [
      ...prev,
      {
        id: genMsgId(),
        role: "model",
        text: "⏹️ Stopped.",
        timestamp: Date.now(),
      },
    ]);
  }, []);

  // （已移除浏览器页摘要功能）

  // --- Drag and Drop for Files/Text ---
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);

    const text = e.dataTransfer.getData("text");
    if (text) {
      setCatState(CatState.SURPRISED);
      setIsChatOpen(true);
      const charCount = text.length;

      // 如果有正在流式的回复，先静默中止
      if (streamingMessage) {
        llmService.abortStream();
        setStreamingMessage(null);
        setCatState(CatState.IDLE);
      }

      // 显示短提示（3 秒自动消失）
      if (dropNoticeTimer.current) clearTimeout(dropNoticeTimer.current);
      setDropNotice(`Dropped text (${charCount} chars)`);
      dropNoticeTimer.current = setTimeout(() => setDropNotice(null), 3000);

      // 仍然把完整内容发送给模型，并在气泡中展示完整内容
      handleSendMessage(
        `The user dropped this text. Respond concisely based on it. Content:\n"""${text}"""`,
        { displayText: text, force: true }
      );
    }
  };

  const handleCatClick = () => {
    if (isDraggingRef.current) return;
    markInteraction();
    // 第一次点击：只撸猫（爱心），不打开聊天；爱心存在时再点一次才打开聊天
    if (catState === CatState.HAPPY) {
      setIsChatOpen(true);
    } else {
      setCatState(CatState.HAPPY);
      generateAISpeech("User is petting/clicking the cat affectionately");
    }
  };

  // Electron 窗口拖拽处理
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!isElectron) return;

    // 只在点击背景区域或猫咪时允许拖拽
    const target = e.target as HTMLElement;
    const isClickableArea = target.closest(
      ".chat-window, .chat-content, button, input, textarea"
    );

    if (isClickableArea) return;

    setIsDragging(true);
    dragStartPos.current = { x: e.screenX, y: e.screenY };
    lastDelta.current = { x: 0, y: 0 };
  };

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging || !isElectron) return;

      lastDelta.current = {
        x: e.screenX - dragStartPos.current.x,
        y: e.screenY - dragStartPos.current.y,
      };

      if (
        Math.abs(lastDelta.current.x) > 3 ||
        Math.abs(lastDelta.current.y) > 3
      ) {
        isDraggingRef.current = true;
      }

      if (moveRaf.current) return;
      moveRaf.current = requestAnimationFrame(() => {
        const targetX = windowStartPos.current.x + lastDelta.current.x;
        const targetY = windowStartPos.current.y + lastDelta.current.y;
        window.electronAPI.moveWindow(targetX, targetY);
        moveRaf.current = null;
      });
    },
    [isDragging]
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
    if (moveRaf.current) {
      cancelAnimationFrame(moveRaf.current);
      moveRaf.current = null;
    }
    // 更新缓存的窗口位置
    windowStartPos.current = {
      x: windowStartPos.current.x + lastDelta.current.x,
      y: windowStartPos.current.y + lastDelta.current.y,
    };
    lastDelta.current = { x: 0, y: 0 };

    // 延迟重置拖拽状态，防止误触发点击
    setTimeout(() => {
      isDraggingRef.current = false;
    }, 100);

    // 拖拽结束后复位拖拽状态即可
  }, [isChatOpen]);

  // 监听鼠标移动和释放事件
  useEffect(() => {
    if (isDragging) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
      return () => {
        window.removeEventListener("mousemove", handleMouseMove);
        window.removeEventListener("mouseup", handleMouseUp);
      };
    }
  }, [isDragging, handleMouseMove, handleMouseUp]);

  useEffect(
    () => () => {
      if (moveRaf.current) cancelAnimationFrame(moveRaf.current);
    },
    []
  );

  // 动态设置点击穿透 - 鼠标在透明区域时穿透
  useEffect(() => {
    if (!isElectron) return;

    const handleGlobalMouseMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // 检查是否在可点击区域
      const isInContent = target.closest(
        ".cat-content, .chat-window, .chat-content, .settings-form, button, input, textarea, select"
      );

      // 如果不在内容区域，设置点击穿透
      if (window.electronAPI?.setIgnoreMouse) {
        window.electronAPI.setIgnoreMouse(!isInContent);
      }
    };

    window.addEventListener("mousemove", handleGlobalMouseMove);
    return () => {
      window.removeEventListener("mousemove", handleGlobalMouseMove);
    };
  }, []);

  // --- Render Settings Form ---
  const SettingsForm = () => {
    const [localSettings, setLocalSettings] = useState(settings);

    // Sync localSettings when settings panel is opened (refresh from saved state)
    useEffect(() => {
      if (isSettingsOpen) {
        setLocalSettings(settings);
      }
    }, [isSettingsOpen]);

    return (
      <div
        className="settings-form flex flex-col h-full bg-slate-50 font-mono text-sm"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 pb-2 custom-scrollbar">
          <h3 className="text-xl font-bold text-slate-800 mb-4 border-b-2 border-slate-200 pb-2">
            Config.ini
          </h3>

          <label className="block mb-3">
            <span className="text-slate-500 block mb-1">API Endpoint</span>
            <input
              className="w-full bg-white border-2 border-slate-300 p-2 rounded focus:border-orange-400 outline-none"
              value={localSettings.apiUrl}
              onChange={(e) =>
                setLocalSettings({ ...localSettings, apiUrl: e.target.value })
              }
            />
          </label>

          <label className="block mb-3 flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              className="w-4 h-4 accent-orange-500 border-2 border-slate-300 rounded"
              checked={localSettings.disableThinking}
              onChange={(e) =>
                setLocalSettings({
                  ...localSettings,
                  disableThinking: e.target.checked,
                })
              }
            />
            <span className="text-slate-700">
              {"Disable Thinking (\\no_think)"}
            </span>
          </label>

          {/* Pomodoro Duration Settings */}
          <div className="block mb-4">
            <div className="flex items-center gap-2 mb-2">
              <Clock size={16} className="text-slate-500" />
              <span className="text-slate-500">Pomodoro Durations (min)</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[11px] text-slate-400 block mb-1">
                  Focus
                </span>
                <input
                  type="number"
                  min="1"
                  max="120"
                  className="w-full bg-white border-2 border-slate-300 p-2 rounded focus:border-orange-400 outline-none text-center"
                  value={Math.floor(pomodoro.focusDuration / 60)}
                  onChange={(e) => {
                    const minutes = Math.max(
                      1,
                      Math.min(120, parseInt(e.target.value) || 25)
                    );
                    persistPomodoroConfig({
                      focusDuration: minutes * 60,
                      shortBreakDuration: pomodoro.shortBreakDuration,
                      longBreakDuration: pomodoro.longBreakDuration,
                      cyclesUntilLong: pomodoro.cyclesUntilLong,
                    });
                  }}
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-slate-400 block mb-1">
                  Short
                </span>
                <input
                  type="number"
                  min="1"
                  max="60"
                  className="w-full bg-white border-2 border-slate-300 p-2 rounded focus:border-orange-400 outline-none text-center"
                  value={Math.floor(pomodoro.shortBreakDuration / 60)}
                  onChange={(e) => {
                    const minutes = Math.max(
                      1,
                      Math.min(60, parseInt(e.target.value) || 5)
                    );
                    persistPomodoroConfig({
                      focusDuration: pomodoro.focusDuration,
                      shortBreakDuration: minutes * 60,
                      longBreakDuration: pomodoro.longBreakDuration,
                      cyclesUntilLong: pomodoro.cyclesUntilLong,
                    });
                  }}
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-slate-400 block mb-1">
                  Long
                </span>
                <input
                  type="number"
                  min="1"
                  max="60"
                  className="w-full bg-white border-2 border-slate-300 p-2 rounded focus:border-orange-400 outline-none text-center"
                  value={Math.floor(pomodoro.longBreakDuration / 60)}
                  onChange={(e) => {
                    const minutes = Math.max(
                      1,
                      Math.min(60, parseInt(e.target.value) || 15)
                    );
                    persistPomodoroConfig({
                      focusDuration: pomodoro.focusDuration,
                      shortBreakDuration: pomodoro.shortBreakDuration,
                      longBreakDuration: minutes * 60,
                      cyclesUntilLong: pomodoro.cyclesUntilLong,
                    });
                  }}
                />
              </label>
            </div>
          </div>

          {/* Reminders Panel */}
          <div className="block mb-4">
            <div className="flex items-center gap-2 mb-2">
              <Bell size={16} className="text-slate-500" />
              <span className="text-slate-500">Pending Reminders</span>
            </div>
            <div className="bg-white border-2 border-slate-300 rounded p-2 max-h-32 overflow-y-auto custom-scrollbar">
              {reminders.length === 0 ? (
                <div className="text-slate-400 text-center py-2 text-xs">
                  No pending reminders
                </div>
              ) : (
                <ul className="space-y-1">
                  {reminders.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center justify-between gap-2 py-1 px-2 bg-slate-50 rounded hover:bg-slate-100 transition-colors"
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <Clock size={12} className="text-orange-500 shrink-0" />
                        <span className="truncate text-xs text-slate-700">
                          {r.task}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] text-slate-400">
                          {(() => {
                            const triggerDate = new Date(r.triggerAt);
                            const now = new Date();
                            const today = new Date(
                              now.getFullYear(),
                              now.getMonth(),
                              now.getDate()
                            );
                            const triggerDay = new Date(
                              triggerDate.getFullYear(),
                              triggerDate.getMonth(),
                              triggerDate.getDate()
                            );

                            const timeStr = triggerDate.toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            });

                            // 今天只显示时间，其他日期显示 月/日 时间
                            if (triggerDay.getTime() === today.getTime()) {
                              return timeStr;
                            } else {
                              return `${
                                triggerDate.getMonth() + 1
                              }/${triggerDate.getDate()} ${timeStr}`;
                            }
                          })()}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteReminder(r.id)}
                          className="text-slate-400 hover:text-red-500 transition-colors p-0.5"
                          title="Delete reminder"
                          aria-label="Delete reminder"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="block mb-4 flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <span className="text-slate-500">System Prompt</span>
              <button
                type="button"
                className="text-slate-500 hover:text-orange-600 transition-colors"
                onClick={() =>
                  setLocalSettings((prev) => ({
                    ...prev,
                    systemPrompt: DEFAULT_SETTINGS.systemPrompt,
                  }))
                }
                title="Reset to default prompt"
                aria-label="Reset to default prompt"
              >
                <RotateCcw size={16} />
              </button>
            </div>
            <textarea
              className="w-full flex-1 min-h-[100px] bg-white border-2 border-slate-300 p-2 rounded focus:border-orange-400 outline-none resize-none"
              value={localSettings.systemPrompt}
              onChange={(e) =>
                setLocalSettings({
                  ...localSettings,
                  systemPrompt: e.target.value,
                })
              }
            />
          </div>
        </div>

        {/* Fixed Footer Buttons */}
        <div className="shrink-0 p-3 pt-2 bg-slate-100 border-t border-slate-200 flex gap-2">
          <button
            onClick={() => saveSettings(localSettings)}
            className="flex-1 bg-slate-800 text-white py-2 px-3 rounded hover:bg-slate-700 flex items-center justify-center gap-1.5 transition-colors text-xs"
          >
            <Save size={12} /> Save
          </button>
          <button
            onClick={() => {
              if (
                confirm(
                  "Clear all settings and reset to defaults? This will reload the app."
                )
              ) {
                Object.keys(STORAGE_KEYS).forEach((key) => {
                  localStorage.removeItem(
                    STORAGE_KEYS[key as keyof typeof STORAGE_KEYS]
                  );
                });
                window.location.reload();
              }
            }}
            className="bg-red-600 text-white py-2 px-3 rounded hover:bg-red-700 flex items-center justify-center gap-1.5 transition-colors text-xs"
          >
            <Trash2 size={12} /> Reset
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="w-screen h-screen overflow-hidden relative"
      style={{
        background: "transparent",
        cursor: isDragging ? "grabbing" : "default",
        overflow: "visible",
        paddingTop: "20px",
      }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onMouseDown={handleMouseDown}
    >
      {/* 移除背景文字，保持透明 */}

      <div className="absolute inset-0 flex items-start justify-center pt-2">
        <div
          className="flex flex-col items-center gap-6 px-4"
          style={{ marginTop: "4px" }}
        >
          <div
            className="relative group cat-area"
            ref={catContainerRef}
            style={{
              marginBottom: "16px",
              marginTop: "4px",
              paddingTop: "72px",
              zIndex: 30,
              overflow: "visible",
            }}
          >
            {isDraggingFile && (
              <div className="absolute -top-12 left-1/2 -translate-x-1/2 bg-yellow-300 text-black px-2 py-1 text-xs border-2 border-black font-bold whitespace-nowrap animate-bounce pointer-events-none">
                GIVE ME!
              </div>
            )}
            <div className="cat-content">
              <PixelCat
                state={catState}
                onClick={handleCatClick}
                speechBubble={speechBubble ?? undefined}
              />
            </div>
          </div>

          {/* Floating Pixel Timer - Shows when chat is closed and pomodoro is running */}
          {!isChatOpen && pomodoro.phase !== "idle" && (
            <div
              className="flex flex-col items-center gap-1 animate-pulse"
              style={{ marginTop: "-8px" }}
            >
              {/* Pixel-style timer display */}
              <div
                className="px-4 py-2 bg-slate-900 border-4 border-slate-700 rounded-lg shadow-lg"
                style={{
                  fontFamily: "'Courier New', monospace",
                  imageRendering: "pixelated",
                }}
              >
                <div className="flex items-center gap-2">
                  {/* Tomato icon - pixel style */}
                  <div
                    className="w-4 h-4 bg-red-500 rounded-full border-2 border-red-700"
                    style={{ boxShadow: "inset -2px -2px 0 rgba(0,0,0,0.3)" }}
                  />
                  <span
                    className="text-lg font-bold tracking-wider"
                    style={{
                      color: pomodoro.phase === "focus" ? "#fb923c" : "#4ade80",
                      textShadow: "2px 2px 0 rgba(0,0,0,0.5)",
                    }}
                  >
                    {formatTime(pomoRemaining)}
                  </span>
                </div>
                <div
                  className="text-[10px] text-center mt-1 capitalize"
                  style={{ color: "#94a3b8" }}
                >
                  {pomodoro.phase === "focus"
                    ? "🍅 Focus"
                    : pomodoro.phase === "shortBreak"
                    ? "☕ Break"
                    : pomodoro.phase === "longBreak"
                    ? "🌟 Long Break"
                    : pomodoro.phase === "paused"
                    ? "⏸️ Paused"
                    : ""}
                </div>
              </div>
            </div>
          )}

          {isChatOpen && (
            <div
              ref={chatWindowRef}
              className="w-[320px] bg-white border-4 border-slate-800 rounded-lg shadow-2xl flex flex-col overflow-hidden"
              style={{ height: "520px", maxHeight: "80vh" }}
            >
              {/* Header */}
              <div className="bg-slate-800 text-white p-2 flex justify-between items-center shrink-0">
                <span className="font-bold tracking-wider">
                  {isSettingsOpen ? "CONFIG.SYS" : "Chat.exe"}
                </span>
                <div className="flex items-center gap-1">
                  {isSettingsOpen ? (
                    <>
                      <button
                        onClick={() => setIsSettingsOpen(false)}
                        className="hover:bg-slate-600 px-2 py-1 rounded transition-colors text-sm font-bold"
                        title="Back to Chat"
                      >
                        ←
                      </button>
                      <button
                        onClick={() => setIsChatOpen(false)}
                        className="hover:bg-red-500 p-1 rounded transition-colors ml-1"
                        title="Close"
                      >
                        <X size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={handleClearChat}
                        className="hover:bg-slate-600 p-1 rounded transition-colors"
                        title="Clear history"
                      >
                        <Trash2 size={14} />
                      </button>
                      <button
                        onClick={() => setIsSettingsOpen(true)}
                        className="hover:bg-slate-600 p-1 rounded transition-colors"
                        title="Settings"
                      >
                        <Settings size={14} />
                      </button>
                      <button
                        onClick={() => setIsChatOpen(false)}
                        className="hover:bg-red-500 p-1 rounded transition-colors ml-1"
                        title="Close"
                      >
                        <X size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Content Area: Either Chat or Settings */}
              <div className="flex-1 overflow-hidden relative flex flex-col">
                {isSettingsOpen ? (
                  <SettingsForm />
                ) : (
                  <>
                    {/* Collapsible Panels - Fixed above messages */}
                    <div
                      className="shrink-0 p-3 pb-0 bg-slate-50 space-y-2"
                      onWheel={(e) => e.stopPropagation()}
                    >
                      {/* Pomodoro Panel */}
                      <div className="border-2 border-slate-300 bg-white rounded-lg text-xs">
                        <button
                          onClick={() =>
                            setIsPomodoroCollapsed(!isPomodoroCollapsed)
                          }
                          className="w-full p-2 flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors rounded-t-md"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-base text-slate-700">
                              Pomodoro
                            </span>
                            <span className="text-slate-500 text-sm capitalize">
                              {pomodoro.phase === "idle"
                                ? "idle"
                                : pomodoro.phase}
                            </span>
                            {pomodoro.phase !== "idle" && (
                              <span className="text-orange-500 font-mono text-sm font-semibold">
                                {formatTime(pomoRemaining)}
                              </span>
                            )}
                          </div>
                          {isPomodoroCollapsed ? (
                            <ChevronDown size={14} className="text-slate-400" />
                          ) : (
                            <ChevronUp size={14} className="text-slate-400" />
                          )}
                        </button>
                        {!isPomodoroCollapsed && (
                          <div className="p-2 pt-0 flex flex-col gap-2 border-t border-slate-200">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-lg font-mono text-slate-800">
                                {formatTime(pomoRemaining)}
                              </span>
                              <div className="flex items-center gap-2">
                                {(pomodoro.phase === "focus" ||
                                  pomodoro.phase === "shortBreak" ||
                                  pomodoro.phase === "longBreak") && (
                                  <button
                                    onClick={pausePomodoro}
                                    className="px-2 py-1 bg-slate-200 text-slate-700 rounded border border-slate-300 hover:bg-slate-300"
                                  >
                                    Pause
                                  </button>
                                )}
                                {pomodoro.phase === "paused" ? (
                                  <button
                                    onClick={resumePomodoro}
                                    className="px-2 py-1 bg-green-500 text-white rounded border border-green-600 hover:bg-green-600"
                                  >
                                    Resume
                                  </button>
                                ) : (
                                  <button
                                    onClick={() =>
                                      startPomodoroPhase(
                                        "focus",
                                        pomodoro.phase === "idle"
                                          ? undefined
                                          : pomodoro.remaining
                                      )
                                    }
                                    className="px-2 py-1 bg-orange-400 text-white rounded border border-orange-600 hover:bg-orange-500"
                                  >
                                    {pomodoro.phase === "focus"
                                      ? "Restart"
                                      : "Start"}
                                  </button>
                                )}
                                <button
                                  onClick={resetPomodoro}
                                  className="px-2 py-1 bg-slate-100 text-slate-700 rounded border border-slate-300 hover:bg-slate-200"
                                >
                                  Reset
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 text-sm text-slate-600 font-semibold">
                              <span>
                                Cycle: {pomodoro.currentCycle}/
                                {pomodoro.cyclesUntilLong}
                              </span>
                              <span>Done: {pomodoro.completedSessions}</span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Tasks Panel */}
                      <div className="border-2 border-slate-300 bg-white rounded-lg text-xs">
                        <button
                          onClick={() => setIsTasksCollapsed(!isTasksCollapsed)}
                          className="w-full p-2 flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors rounded-t-md"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-base text-slate-700">
                              Today's Goals
                            </span>
                            <span className="text-slate-500 text-sm">
                              {tasksTotal
                                ? `${tasksDone}/${tasksTotal}`
                                : "No goals"}
                            </span>
                          </div>
                          {isTasksCollapsed ? (
                            <ChevronDown size={14} className="text-slate-400" />
                          ) : (
                            <ChevronUp size={14} className="text-slate-400" />
                          )}
                        </button>
                        {!isTasksCollapsed && (
                          <div className="p-2 pt-0 flex flex-col gap-2 border-t border-slate-200">
                            <div className="flex items-center gap-2">
                              <input
                                className="flex-1 border border-slate-300 rounded px-2 py-1 text-xs bg-slate-50"
                                placeholder="Add a quick goal"
                                value={newTaskTitle}
                                onChange={(e) =>
                                  setNewTaskTitle(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") addLearningTask();
                                }}
                              />
                              <button
                                onClick={addLearningTask}
                                className="px-2 py-1 bg-orange-400 text-white rounded border border-orange-600 hover:bg-orange-500"
                              >
                                Add
                              </button>
                              <button
                                onClick={resetLearningTasks}
                                className="px-2 py-1 bg-slate-100 text-slate-700 rounded border border-slate-300 hover:bg-slate-200"
                              >
                                Reset
                              </button>
                            </div>

                            <div className="flex flex-col gap-1 max-h-32 overflow-y-auto custom-scrollbar">
                              {learningTasks.tasks.length === 0 && (
                                <span className="text-slate-400 text-[11px]">
                                  No tasks yet.
                                </span>
                              )}
                              {learningTasks.tasks.map((task) => (
                                <label
                                  key={task.id}
                                  className="flex items-center gap-2 text-slate-700"
                                >
                                  <input
                                    type="checkbox"
                                    className="w-4 h-4 accent-orange-500 border-2 border-slate-300 rounded"
                                    checked={task.done}
                                    onChange={() => toggleLearningTask(task.id)}
                                  />
                                  <span
                                    className={`text-base ${
                                      task.done
                                        ? "line-through text-slate-400"
                                        : ""
                                    }`}
                                  >
                                    {task.title}
                                  </span>
                                </label>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Scrollable Messages Area */}
                    <div className="flex-1 overflow-y-auto p-3 custom-scrollbar bg-slate-50 chat-content">
                      {dropNotice && (
                        <div className="w-fit mx-auto mb-2 px-3 py-1 text-xs rounded-full bg-slate-200 text-slate-600 border border-slate-300 shadow-sm">
                          {dropNotice}
                        </div>
                      )}
                      {messages.map((msg) => (
                        <ChatBubble key={msg.id} message={msg} />
                      ))}
                      {/* Streaming message */}
                      {streamingMessage && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="flex justify-start mb-4"
                        >
                          <div className="max-w-[80%] p-3 rounded-2xl rounded-tl-none shadow-sm border-2 bg-white border-orange-200 text-slate-800">
                            {/* Thinking section */}
                            {(streamingMessage.isThinking ||
                              streamingMessage.thinking) && (
                              <div className="mb-2">
                                <div className="flex items-center gap-1 text-xs text-slate-500">
                                  <Loader2
                                    size={14}
                                    className={
                                      streamingMessage.isThinking
                                        ? "animate-spin"
                                        : "opacity-70"
                                    }
                                  />
                                  <span>
                                    Thinking
                                    {streamingMessage.isThinking ? "..." : ""}
                                  </span>
                                </div>
                                {streamingMessage.thinking && (
                                  <div className="mt-2 p-2 bg-slate-100 rounded-lg text-xs text-slate-600 border border-slate-200 max-h-24 overflow-y-auto">
                                    <pre className="whitespace-pre-wrap font-mono">
                                      {streamingMessage.thinking}
                                    </pre>
                                  </div>
                                )}
                              </div>
                            )}
                            {/* Content */}
                            {streamingMessage.content ? (
                              <p className="text-lg leading-tight whitespace-pre-wrap break-words break-all">
                                {streamingMessage.content}
                                <motion.span
                                  animate={{ opacity: [1, 0] }}
                                  transition={{
                                    duration: 0.5,
                                    repeat: Infinity,
                                  }}
                                  className="inline-block w-2 h-4 bg-orange-400 ml-1 align-middle"
                                />
                              </p>
                            ) : !streamingMessage.isThinking &&
                              !streamingMessage.thinking ? (
                              <div className="flex items-center gap-2 text-slate-500">
                                <Loader2 size={16} className="animate-spin" />
                                <span className="text-sm">Connecting...</span>
                              </div>
                            ) : null}
                          </div>
                        </motion.div>
                      )}
                      <div ref={messagesEndRef} />
                    </div>

                    <div className="p-2 border-t-4 border-slate-200 bg-white shrink-0 chat-content">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSendMessage(inputValue);
                        }}
                        className="flex gap-2"
                      >
                        <input
                          ref={inputRef}
                          className="flex-1 bg-slate-100 border-2 border-slate-300 p-2 text-sm outline-none focus:border-orange-400 font-mono"
                          placeholder="Type here..."
                          value={inputValue}
                          onChange={(e) => setInputValue(e.target.value)}
                          autoFocus
                        />
                        <button
                          type={streamingMessage ? "button" : "submit"}
                          onClick={
                            streamingMessage ? handleStopStreaming : undefined
                          }
                          disabled={!streamingMessage && !inputValue.trim()}
                          className={`p-2 border-b-4 active:border-b-0 active:mt-1 transition-all disabled:opacity-50 ${
                            streamingMessage
                              ? "bg-red-500 text-white border-red-700 hover:bg-red-600"
                              : "bg-orange-400 text-white border-orange-600 hover:bg-orange-500"
                          }`}
                        >
                          {streamingMessage ? "⏹ Stop" : <Send size={16} />}
                        </button>
                      </form>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;
