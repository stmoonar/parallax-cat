import React, { useEffect, useRef, useState, useCallback } from "react";

export type ChatPosition = "top" | "bottom" | "left" | "right";

interface Params {
  isChatOpen: boolean;
  chatRef: React.RefObject<HTMLDivElement>;
  catRef: React.RefObject<HTMLDivElement>;
}

export function useChatLayout({ isChatOpen, chatRef, catRef }: Params) {
  const updatingRef = useRef(false);
  const [chatPosition, setChatPosition] = useState<ChatPosition>("top");

  const updateChatPosition = useCallback(() => {
    if (!isChatOpen || updatingRef.current) return;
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
      const margin = 32;

      let spaceTop = catCenterY;
      let spaceBottom = screenHeight - catCenterY;
      let spaceLeft = catCenterX;
      let spaceRight = screenWidth - catCenterX;

      // 惩罚越界方向
      if (chatRect) {
        const edge = 12;
        if (chatRect.bottom > screenHeight - edge) spaceBottom = -Infinity;
        if (chatRect.top < edge) spaceTop = -Infinity;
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
      const best =
        fit.length > 0
          ? fit.sort((a, b) => b.space - a.space)[0]
          : candidates.sort((a, b) => b.space - a.space)[0];
      setChatPosition(best.dir);
    } finally {
      updatingRef.current = false;
    }
  }, [isChatOpen, catRef, chatRef]);

  useEffect(() => {
    if (!isChatOpen) return;
    updateChatPosition();
  }, [isChatOpen, updateChatPosition]);

  return { chatPosition, updateChatPosition };
}
