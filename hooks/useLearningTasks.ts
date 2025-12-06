import { useState, useCallback, useEffect } from "react";
import { LearningTask, LearningTasksState } from "../types";
import { DEFAULT_TASKS, STORAGE_KEYS } from "../constants/defaults";

interface UseLearningTasksReturn {
  learningTasks: LearningTasksState;
  tasksDone: number;
  tasksTotal: number;
  newTaskTitle: string;
  setNewTaskTitle: (title: string) => void;
  addLearningTask: () => void;
  toggleLearningTask: (id: string) => void;
  resetLearningTasks: () => void;
}

export function useLearningTasks(): UseLearningTasksReturn {
  const [learningTasks, setLearningTasks] =
    useState<LearningTasksState>(DEFAULT_TASKS);
  const [newTaskTitle, setNewTaskTitle] = useState("");

  const tasksDone = learningTasks.tasks.filter((t) => t.done).length;
  const tasksTotal = learningTasks.tasks.length;

  // Load tasks on mount with date-based reset
  useEffect(() => {
    const savedTasks = localStorage.getItem(STORAGE_KEYS.tasks);
    if (savedTasks) {
      try {
        const parsed: LearningTasksState = JSON.parse(savedTasks);
        const today = new Date().toISOString().slice(0, 10);
        if (parsed.date === today) {
          setLearningTasks({ ...DEFAULT_TASKS, ...parsed });
        } else {
          // New day - reset tasks
          const newTasks = { ...DEFAULT_TASKS, date: today };
          setLearningTasks(newTasks);
          localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(newTasks));
        }
      } catch (e) {
        console.error("Failed to parse tasks", e);
      }
    }
  }, []);

  const persistTasks = useCallback((state: LearningTasksState) => {
    setLearningTasks(state);
    localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(state));
  }, []);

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
  }, [learningTasks, newTaskTitle, persistTasks]);

  const toggleLearningTask = useCallback(
    (id: string) => {
      const today = new Date().toISOString().slice(0, 10);
      const next: LearningTasksState = {
        date: learningTasks.date || today,
        tasks: learningTasks.tasks.map((t) =>
          t.id === id ? { ...t, done: !t.done } : t
        ),
      };
      persistTasks(next);
    },
    [learningTasks, persistTasks]
  );

  const resetLearningTasks = useCallback(() => {
    const today = new Date().toISOString().slice(0, 10);
    const next: LearningTasksState = { ...DEFAULT_TASKS, date: today };
    persistTasks(next);
    setNewTaskTitle("");
  }, [persistTasks]);

  return {
    learningTasks,
    tasksDone,
    tasksTotal,
    newTaskTitle,
    setNewTaskTitle,
    addLearningTask,
    toggleLearningTask,
    resetLearningTasks,
  };
}
