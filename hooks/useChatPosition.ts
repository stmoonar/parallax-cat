import React, { useCallback, useEffect, useRef } from "react";

interface Params {
  isChatOpen: boolean;
  chatRef: React.RefObject<HTMLDivElement>;
  catRef: React.RefObject<HTMLDivElement>;
  isDraggingRef: React.MutableRefObject<boolean>;
  setChatPosition: (pos: "top" | "bottom" | "left" | "right") => void;
  onPositioned?: () => void;
}

// 计算聊天框最佳位置（基于 viewport 空间）
export const useChatPosition = ({
  isChatOpen,
  chatRef,
  catRef,
  isDraggingRef,
  setChatPosition,
  onPositioned,
}: Params) => {
  const updatingRef = useRef(false);

  const updateChatPosition = useCallback(async () => {
    if (updatingRef.current || isDraggingRef.current) return;
    updatingRef.current = true;
    try {
      const screenWidth = window.innerWidth;
      const screenHeight = window.innerHeight;

      const catRect = catRef.current?.getBoundingClientRect();
      const chatRect = chatRef.current?.getBoundingClientRect();

      const fallbackCatSize = { width: 240, height: 240 };

      const catCenterX =
        (catRect?.left ?? screenWidth / 2 - fallbackCatSize.width / 2) +
        (catRect?.width ?? fallbackCatSize.width) / 2;
      const catCenterY =
        (catRect?.top ?? screenHeight / 2 - fallbackCatSize.height / 2) +
        (catRect?.height ?? fallbackCatSize.height) / 2;

      const chatWidth = chatRect?.width ?? 320;
      const chatHeight = chatRect?.height ?? 420;
      const margin = 50;

      let spaceTop = catCenterY;
      let spaceBottom = screenHeight - catCenterY;
      let spaceLeft = catCenterX;
      let spaceRight = screenWidth - catCenterX;

      // 已经超出屏幕上下边界时，惩罚对应方向
      if (chatRect && isChatOpen) {
        const edge = 12;
        if (chatRect.bottom > screenHeight - edge) {
          spaceBottom = -Infinity;
        }
        if (chatRect.top < edge) {
          spaceTop = -Infinity;
        }
      }

      const candidates = [
        {
          dir: "bottom" as const,
          space: spaceBottom,
          need: chatHeight + margin,
        },
        { dir: "top" as const, space: spaceTop, need: chatHeight + margin },
        { dir: "right" as const, space: spaceRight, need: chatWidth + margin },
        { dir: "left" as const, space: spaceLeft, need: chatWidth + margin },
      ];

      const fit = candidates.filter((c) => c.space >= c.need);
      if (fit.length > 0) {
        fit.sort((a, b) => b.space - a.space);
        setChatPosition(fit[0].dir);
      } else {
        candidates.sort((a, b) => b.space - a.space);
        setChatPosition(candidates[0].dir);
      }

      onPositioned?.();
    } finally {
      updatingRef.current = false;
    }
  }, [
    catRef,
    chatRef,
    isChatOpen,
    isDraggingRef,
    onPositioned,
    setChatPosition,
  ]);

  // 聊天框打开或消息变化时更新
  useEffect(() => {
    if (isChatOpen) {
      updateChatPosition();
    }
  }, [isChatOpen, updateChatPosition]);

  // 定时纠正（避免长时间停留不可见位置）
  useEffect(() => {
    if (!isChatOpen) return;
    const timer = setInterval(() => {
      if (!isDraggingRef.current) updateChatPosition();
    }, 400);
    return () => clearInterval(timer);
  }, [isChatOpen, isDraggingRef, updateChatPosition]);

  return { updateChatPosition };
};
