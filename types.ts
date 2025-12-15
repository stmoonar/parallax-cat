export enum CatState {
  IDLE = "IDLE",
  SLEEPING = "SLEEPING",
  HAPPY = "HAPPY",
  THINKING = "THINKING",
  TALKING = "TALKING",
  SURPRISED = "SURPRISED",
  ALERT = "ALERT",  // 新增：提醒触发时的状态
}

export interface Message {
  id: string;
  role: "user" | "model";
  text: string;
  thinking?: string;
  timestamp: number;
}

export type CatTheme = {
  primary: string;
  secondary: string;
  eyes: string;
  cheeks: string;
};

export interface AppSettings {
  apiUrl: string;
  systemPrompt: string;
  disableThinking: boolean;
}

// Pomodoro types
export type PomodoroPhase =
  | "idle"
  | "focus"
  | "shortBreak"
  | "longBreak"
  | "paused";

// Config that should be persisted (duration settings only)
export interface PomodoroConfig {
  focusDuration: number; // seconds
  shortBreakDuration: number;
  longBreakDuration: number;
  cyclesUntilLong: number;
}

// Full state including runtime state (not persisted)
export interface PomodoroState extends PomodoroConfig {
  phase: PomodoroPhase;
  currentCycle: number;
  startedAt?: number; // epoch ms
  remaining?: number; // seconds when paused
  completedSessions: number;
  targetPhase?: PomodoroPhase; // phase to resume when paused
}

// Learning tasks types
export interface LearningTask {
  id: string;
  title: string;
  done: boolean;
}

export interface LearningTasksState {
  date: string; // YYYY-MM-DD
  tasks: LearningTask[];
}

// Reminder types
export interface Reminder {
  id: string;
  task: string;
  triggerAt: number; // epoch ms
  timerId?: ReturnType<typeof setTimeout>;
}
