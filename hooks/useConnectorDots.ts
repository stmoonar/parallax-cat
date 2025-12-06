import React, { useCallback, useState } from "react";

type Dot = { x: number; y: number; size: number };

interface Params {
  isChatOpen: boolean;
  chatRef: React.RefObject<HTMLDivElement>;
  catRef: React.RefObject<HTMLDivElement>;
}

export const useConnectorDots = ({ isChatOpen, chatRef, catRef }: Params) => {
  const [connectorDots, setConnectorDots] = useState<Dot[]>([]);

  const refreshConnectorDots = useCallback(() => {
    if (!isChatOpen || !chatRef.current || !catRef.current) return;

    const chatRect = chatRef.current.getBoundingClientRect();
    const catRect = catRef.current.getBoundingClientRect();

    const start = {
      x: chatRect.left + chatRect.width / 2,
      y: chatRect.top + chatRect.height / 2,
    };
    const end = {
      x: catRect.left + catRect.width / 2,
      y: catRect.top + catRect.height / 2,
    };

    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / dist;
    const uy = dy / dist;

    // 紧凑的三段，限制总跨度，留出头尾空隙
    const headOffset = Math.min(16, dist * 0.12);
    const tailOffset = Math.min(20, dist * 0.18);
    const usable = Math.max(32, dist - headOffset - tailOffset);
    const span = Math.min(usable, 140);

    const base = headOffset;
    const p1 = base;
    const p2 = base + span * 0.42;
    const p3 = base + span * 0.78;

    const sizes = [10, 8, 6];

    const dots = [p1, p2, p3].map((len, i) => ({
      x: start.x + ux * len,
      y: start.y + uy * len,
      size: sizes[i],
    }));

    setConnectorDots(dots);
  }, [isChatOpen, chatRef, catRef]);

  return { connectorDots, refreshConnectorDots };
};
