import React, { useState, useRef, useCallback, useEffect } from "react";
import { isElectron } from "../constants/defaults";

interface UseWindowDragReturn {
  isDragging: boolean;
  handleMouseDown: (e: React.MouseEvent) => void;
}

export function useWindowDrag(): UseWindowDragReturn {
  const [isDragging, setIsDragging] = useState(false);
  const dragStartPos = useRef({ x: 0, y: 0 });
  const windowStartPos = useRef({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const moveRaf = useRef<number | null>(null);
  const lastDelta = useRef({ x: 0, y: 0 });

  // Initialize window position
  useEffect(() => {
    if (!isElectron) return;
    window.electronAPI?.getWindowPosition().then(([x, y]) => {
      windowStartPos.current = { x, y };
    });
  }, []);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!isElectron) return;

    // Only allow drag on background or cat area
    const target = e.target as HTMLElement;
    const isClickableArea = target.closest(
      ".chat-window, .chat-content, button, input, textarea"
    );

    if (isClickableArea) return;

    setIsDragging(true);
    dragStartPos.current = { x: e.screenX, y: e.screenY };
    lastDelta.current = { x: 0, y: 0 };
  }, []);

  // Handle mouse events for dragging
  useEffect(() => {
    if (!isElectron) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      isDraggingRef.current = true;

      const dx = e.screenX - dragStartPos.current.x;
      const dy = e.screenY - dragStartPos.current.y;

      // Only update if delta changed
      if (dx !== lastDelta.current.x || dy !== lastDelta.current.y) {
        lastDelta.current = { x: dx, y: dy };

        if (moveRaf.current) cancelAnimationFrame(moveRaf.current);
        moveRaf.current = requestAnimationFrame(() => {
          const newX = windowStartPos.current.x + dx;
          const newY = windowStartPos.current.y + dy;
          window.electronAPI?.moveWindow(newX, newY);
        });
      }
    };

    const handleMouseUp = async () => {
      if (isDragging) {
        setIsDragging(false);
        // Update window position reference
        if (window.electronAPI) {
          const [x, y] = await window.electronAPI.getWindowPosition();
          windowStartPos.current = { x, y };
        }
        // Small delay to prevent click
        setTimeout(() => {
          isDraggingRef.current = false;
        }, 50);
      }
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      if (moveRaf.current) cancelAnimationFrame(moveRaf.current);
    };
  }, [isDragging]);

  // Handle click-through for transparent areas
  useEffect(() => {
    if (!isElectron) return;

    const handleGlobalMouseMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const isInContent = target.closest(
        ".cat-area, .chat-window, .chat-content, .settings-form, button, input, textarea, select"
      );
      window.electronAPI?.setIgnoreMouse(!isInContent);
    };

    document.addEventListener("mousemove", handleGlobalMouseMove);
    return () => {
      document.removeEventListener("mousemove", handleGlobalMouseMove);
    };
  }, []);

  return {
    isDragging,
    handleMouseDown,
  };
}
