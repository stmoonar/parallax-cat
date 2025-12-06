import { useState, useCallback, useEffect, useRef } from "react";
import { Reminder, Message } from "../types";
import { STORAGE_KEYS } from "../constants/defaults";

interface UseRemindersCallbacks {
  onReminderTrigger?: (task: string) => void;
  addMessage?: (message: Message) => void;
  showNotification?: (title: string, body: string) => void;
}

interface UseRemindersReturn {
  reminders: Reminder[];
  handleReminder: (task: string, delaySeconds: number) => void;
  deleteReminder: (id: string) => void;
}

export function useReminders(
  callbacks: UseRemindersCallbacks = {}
): UseRemindersReturn {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const reminderTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const { onReminderTrigger, addMessage, showNotification } = callbacks;

  // Trigger a reminder
  const triggerReminder = useCallback(
    (id: string, task: string) => {
      onReminderTrigger?.(task);
      showNotification?.("⏰ Parallax Cat Reminder", `MRRP! ${task}!`);
      addMessage?.({
        id: Date.now().toString(),
        role: "model",
        text: `⏰ MRRP! REMINDER: ${task}!`,
        timestamp: Date.now(),
      });

      // Remove from state and storage
      setReminders((prev) => {
        const updated = prev.filter((r) => r.id !== id);
        localStorage.setItem(STORAGE_KEYS.reminders, JSON.stringify(updated));
        return updated;
      });
      reminderTimersRef.current.delete(id);
    },
    [onReminderTrigger, addMessage, showNotification]
  );

  // Load and restore pending reminders on mount
  useEffect(() => {
    const savedReminders = localStorage.getItem(STORAGE_KEYS.reminders);
    if (savedReminders) {
      try {
        const parsed: Reminder[] = JSON.parse(savedReminders);
        const now = Date.now();
        // Filter out expired reminders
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
  }, [triggerReminder]);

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

  return {
    reminders,
    handleReminder,
    deleteReminder,
  };
}
