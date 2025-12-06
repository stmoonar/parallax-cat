import { useState, useCallback, useEffect } from "react";
import {
  PomodoroPhase,
  PomodoroConfig,
  PomodoroState,
  Message,
} from "../types";
import { DEFAULT_POMODORO, STORAGE_KEYS } from "../constants/defaults";

interface UsePomodoroCallbacks {
  onPhaseChange?: (phase: PomodoroPhase) => void;
  onFocusComplete?: () => void;
  onBreakComplete?: () => void;
  showNotification?: (title: string, body: string) => void;
  addMessage?: (message: Message) => void;
}

interface UsePomodoroReturn {
  pomodoro: PomodoroState;
  pomoRemaining: number | null;
  formatTime: (sec: number | null) => string;
  startPomodoroPhase: (
    phase: "focus" | "shortBreak" | "longBreak",
    remainingOverride?: number
  ) => void;
  pausePomodoro: () => void;
  resumePomodoro: () => void;
  resetPomodoro: () => void;
  persistPomodoroConfig: (config: PomodoroConfig) => void;
  getDurationForPhase: (phase: PomodoroPhase, state?: PomodoroState) => number;
}

export function usePomodoro(
  callbacks: UsePomodoroCallbacks = {}
): UsePomodoroReturn {
  const [pomodoro, setPomodoro] = useState<PomodoroState>(DEFAULT_POMODORO);
  const [pomoRemaining, setPomoRemaining] = useState<number | null>(null);

  const {
    onPhaseChange,
    onFocusComplete,
    onBreakComplete,
    showNotification,
    addMessage,
  } = callbacks;

  // Load pomodoro config on mount
  useEffect(() => {
    const savedPomoConfig = localStorage.getItem(STORAGE_KEYS.pomodoroConfig);
    if (savedPomoConfig) {
      try {
        const config: Partial<PomodoroConfig> = JSON.parse(savedPomoConfig);
        setPomodoro({
          ...DEFAULT_POMODORO,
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
    // Clean up old storage key (migration)
    localStorage.removeItem("parallaxCatPomodoro");
  }, []);

  const formatTime = useCallback((sec: number | null) => {
    if (sec === null || Number.isNaN(sec)) return "--:--";
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, "0");
    const s = Math.floor(sec % 60)
      .toString()
      .padStart(2, "0");
    return `${m}:${s}`;
  }, []);

  const getDurationForPhase = useCallback(
    (phase: PomodoroPhase, state: PomodoroState = pomodoro) => {
      if (phase === "focus") return state.focusDuration;
      if (phase === "shortBreak") return state.shortBreakDuration;
      if (phase === "longBreak") return state.longBreakDuration;
      return 0;
    },
    [pomodoro]
  );

  const persistPomodoroConfig = useCallback((config: PomodoroConfig) => {
    setPomodoro((prev) => ({ ...prev, ...config }));
    localStorage.setItem(STORAGE_KEYS.pomodoroConfig, JSON.stringify(config));
  }, []);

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
      setPomodoro(next);
      setPomoRemaining(duration);
      onPhaseChange?.(phase);
    },
    [getDurationForPhase, pomodoro, onPhaseChange]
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
    setPomodoro(next);
    setPomoRemaining(remaining);
  }, [getDurationForPhase, pomodoro]);

  const resetPomodoro = useCallback(() => {
    const next: PomodoroState = {
      ...DEFAULT_POMODORO,
      focusDuration: pomodoro.focusDuration,
      shortBreakDuration: pomodoro.shortBreakDuration,
      longBreakDuration: pomodoro.longBreakDuration,
      cyclesUntilLong: pomodoro.cyclesUntilLong,
    };
    setPomodoro(next);
    setPomoRemaining(null);
    onPhaseChange?.("idle");
  }, [pomodoro, onPhaseChange]);

  const resumePomodoro = useCallback(() => {
    if (pomodoro.phase !== "paused" || !pomodoro.targetPhase) return;
    startPomodoroPhase(
      pomodoro.targetPhase as "focus" | "shortBreak" | "longBreak",
      pomodoro.remaining
    );
  }, [pomodoro, startPomodoroPhase]);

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
        setPomodoro(next);
        setPomoRemaining(getDurationForPhase(next.phase, next));
        onFocusComplete?.();
        addMessage?.({
          id: Date.now().toString(),
          role: "model",
          text: "Focus session done! What did you learn?",
          timestamp: Date.now(),
        });
        showNotification?.("Pomodoro", "Focus session complete!");
      } else if (phase === "shortBreak" || phase === "longBreak") {
        const next: PomodoroState = {
          ...pomodoro,
          phase: "focus",
          startedAt: Date.now(),
          remaining: undefined,
          targetPhase: undefined,
        };
        setPomodoro(next);
        setPomoRemaining(getDurationForPhase("focus", next));
        onBreakComplete?.();
      }
    },
    [
      getDurationForPhase,
      pomodoro,
      onFocusComplete,
      onBreakComplete,
      addMessage,
      showNotification,
    ]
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

  return {
    pomodoro,
    pomoRemaining,
    formatTime,
    startPomodoroPhase,
    pausePomodoro,
    resumePomodoro,
    resetPomodoro,
    persistPomodoroConfig,
    getDurationForPhase,
  };
}
