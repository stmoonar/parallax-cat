import React, { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence, TargetAndTransition } from 'framer-motion';
import { CatState, CatTheme } from '../types';

interface PixelCatProps {
  state: CatState;
  onClick: () => void;
  speechBubble?: string;
}

// Colors extracted from the user's SVG
const DEFAULT_THEME: CatTheme = {
  primary: '#eab06e',   // Golden Orange
  secondary: '#e9e4d6', // Cream/White
  eyes: '#0b0e08',      // Black (Pupil)
  cheeks: '#fca5a5',    // Red-300 (Cheeks - kept for cuteness)
};

const GREEN_EYE = '#4eae4a'; // From SVG
const OUTLINE = '#0b0e08';   // From SVG

// --- PIXEL ART ASSETS (32x32 Grid) ---
// 0: Trans, 1: Outline, 2: Primary, 3: Secondary(Belly/Muzzle), 4: Cheeks, 5: Nose, 6: Green Iris, 7: Eye White

const IDLE_FRAME_32 = [
  [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
  [0,0,0,0,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,0,0,0,0],
  [0,0,0,1,2,2,2,2,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,2,2,2,1,0,0,0],
  [0,0,1,2,2,2,2,2,2,1,0,0,0,0,0,0,0,0,0,0,0,0,1,2,2,2,2,2,2,1,0,0],
  [0,0,1,2,2,3,3,2,2,1,0,0,0,0,0,0,0,0,0,0,0,0,1,2,2,3,3,2,2,1,0,0],
  [0,1,2,2,3,3,3,3,2,2,1,1,1,1,1,1,1,1,1,1,1,1,2,2,3,3,3,3,2,2,1,0],
  [0,1,2,2,3,3,3,3,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,3,3,3,3,2,2,1,0],
  [0,1,2,2,2,3,3,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,3,3,2,2,2,1,0],
  [0,1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1,0],
  [0,1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1,0],
  [0,1,2,2,2,2,1,1,1,1,1,1,2,2,2,2,2,2,1,1,1,1,1,1,2,2,2,2,2,2,1,0],
  [0,1,2,2,2,1,7,7,7,7,7,7,1,2,2,2,2,1,7,7,7,7,7,7,1,2,2,2,2,2,1,0],
  [0,1,2,2,1,6,6,7,7,7,7,7,7,1,2,2,1,6,6,7,7,7,7,7,7,1,2,2,2,2,1,0],
  [0,1,2,2,1,6,6,7,7,7,7,7,7,1,2,2,1,6,6,7,7,7,7,7,7,1,2,2,2,2,1,0],
  [0,1,2,2,1,6,6,7,7,7,7,7,7,1,2,2,1,6,6,7,7,7,7,7,7,1,2,2,2,2,1,0],
  [0,1,2,2,1,6,6,7,7,7,7,7,7,1,2,2,1,6,6,7,7,7,7,7,7,1,2,2,2,2,1,0],
  [0,1,2,2,2,1,7,7,7,7,7,7,1,2,2,2,2,1,7,7,7,7,7,7,1,2,2,2,2,2,1,0],
  [0,1,2,2,2,2,1,1,1,1,1,1,2,2,5,5,2,2,1,1,1,1,1,1,2,2,2,2,2,2,1,0],
  [0,1,2,2,2,2,2,2,2,2,2,2,2,2,5,5,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1,0],
  [0,1,2,4,4,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,4,4,2,2,2,1,0],
  [0,1,2,4,4,2,2,2,2,2,2,2,2,2,3,3,2,2,2,2,2,2,2,2,2,4,4,2,2,2,1,0],
  [0,1,2,2,2,2,2,2,2,2,2,2,2,3,3,3,3,2,2,2,2,2,2,2,2,2,2,2,2,2,1,0],
  [0,0,1,2,2,2,2,2,2,2,2,2,3,3,3,3,3,3,2,2,2,2,2,2,2,2,2,2,2,1,0,0],
  [0,0,1,2,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,2,2,2,2,2,2,2,2,2,2,1,0,0],
  [0,0,1,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,3,3,2,2,2,2,2,2,2,2,2,1,0,0],
  [0,0,1,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,3,3,2,2,2,2,2,2,2,2,2,1,0,0],
  [0,0,1,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,3,3,2,2,2,2,2,2,2,2,2,1,0,0],
  [0,0,1,2,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,2,2,2,2,2,2,2,2,2,1,0,0,0],
  [0,0,1,2,2,2,2,1,1,2,2,2,3,3,3,3,3,3,2,2,2,1,1,2,2,2,2,2,1,0,0,0],
  [0,0,1,2,2,2,1,3,3,1,2,2,2,2,2,2,2,2,2,2,1,3,3,1,2,2,2,2,1,0,0,0],
  [0,0,1,2,2,2,1,3,3,1,2,2,2,2,2,2,2,2,2,2,1,3,3,1,2,2,2,2,1,0,0,0],
  [0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0],
];

// Sleeping: Close eyes (replace eye area with skin/closed lid)
const SLEEP_FRAME = IDLE_FRAME_32.map((row, y) => {
  if (y >= 11 && y <= 16) {
    return row.map(col => (col === 6 || col === 7) ? 2 : col);
  }
  return row;
});
// Add closed eyelids line
SLEEP_FRAME[14] = SLEEP_FRAME[14].map((col, x) => {
  if ((x >= 6 && x <= 12) || (x >= 18 && x <= 24)) return 1;
  return col;
});

// Emotes
const HEART_FRAME = [
  [0,1,1,0,1,1,0],
  [1,1,1,1,1,1,1],
  [1,1,1,1,1,1,1],
  [0,1,1,1,1,1,0],
  [0,0,1,1,1,0,0],
  [0,0,0,1,0,0,0],
];

const CLOUD_FRAME = [
  [0,0,0,0,0,0,0,0],
  [0,0,1,1,1,0,0,0],
  [0,1,2,2,2,1,0,0],
  [1,2,2,2,2,2,1,0],
  [1,2,2,2,2,2,1,0],
  [0,1,1,1,1,1,0,0],
];

const EXCLAMATION_FRAME = [
  [1,1,1],
  [1,1,1],
  [1,1,1],
  [0,0,0],
  [1,1,1],
  [0,0,0],
];

const PixelCat: React.FC<PixelCatProps> = ({ state, onClick, speechBubble }) => {
  const [blink, setBlink] = useState(false);
  const [pupilOffset, setPupilOffset] = useState({ x: 0, y: 0 });
  const catRef = useRef<HTMLDivElement>(null);

  // Animation Loop logic
  useEffect(() => {
    let blinkTimer: ReturnType<typeof setTimeout>;

    if (state !== CatState.SLEEPING) {
      const scheduleBlink = () => {
        setBlink(true);
        setTimeout(() => setBlink(false), 150);
        blinkTimer = setTimeout(scheduleBlink, Math.random() * 3000 + 2000);
      };
      blinkTimer = setTimeout(scheduleBlink, 2000);
    }

    return () => clearTimeout(blinkTimer);
  }, [state]);

  // Mouse Tracking Logic
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!catRef.current || state === CatState.SLEEPING) return;

      const rect = catRef.current.getBoundingClientRect();
      const catCenterX = rect.left + rect.width / 2;
      const catCenterY = rect.top + rect.height / 2;

      const dx = e.clientX - catCenterX;
      const dy = e.clientY - catCenterY;
      
      const distance = Math.sqrt(dx * dx + dy * dy);
      const maxMove = 2.5; // Pixels to move

      const angle = Math.atan2(dy, dx);
      // Limit movement distance
      const move = Math.min(distance / 15, maxMove);

      setPupilOffset({
        x: Math.cos(angle) * move,
        y: Math.sin(angle) * move
      });
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [state]);

  const getColor = (code: number) => {
    switch(code) {
      case 1: return OUTLINE;
      case 2: return DEFAULT_THEME.primary;
      case 3: return DEFAULT_THEME.secondary;
      case 4: return DEFAULT_THEME.cheeks;
      case 5: return state === CatState.HAPPY ? '#f472b6' : OUTLINE; // Nose pink or dark
      case 6: return GREEN_EYE; // Green Iris
      case 7: return '#ffffff'; // Sclera
      default: return 'transparent';
    }
  };

  const getEmoteColor = (code: number, type: 'heart' | 'cloud' | 'exclamation') => {
    if (code === 0) return 'transparent';
    if (type === 'heart') return '#ef4444'; 
    if (type === 'cloud') return code === 1 ? '#94a3b8' : '#f8fafc'; 
    if (type === 'exclamation') return '#eab308'; 
    return 'transparent';
  };

  const renderGrid = (grid: number[][], colorFn: (c: number) => string, scale: number = 6) => (
    <svg 
      width={grid[0].length * scale} 
      height={grid.length * scale} 
      viewBox={`0 0 ${grid[0].length} ${grid.length}`} 
      className="pixel-art drop-shadow-2xl"
    >
      {grid.map((row, y) => 
        row.map((pixel, x) => (
          pixel !== 0 && (
            <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={colorFn(pixel)} />
          )
        ))
      )}
      
      {/* Dynamic Pupils - Drawn over grid if not sleeping/blinking */}
      {state !== CatState.SLEEPING && !blink && (
        <g fill={DEFAULT_THEME.eyes}>
          {/* Left Pupil Center: approx 9.5, 13.5 based on grid */}
          <rect 
            x={9.5 + pupilOffset.x} 
            y={13.5 + pupilOffset.y} 
            width={2} 
            height={2} 
            rx={0.5}
          />
           {/* Right Pupil Center: approx 21.5, 13.5 based on grid */}
           <rect 
            x={21.5 + pupilOffset.x} 
            y={13.5 + pupilOffset.y} 
            width={2} 
            height={2} 
            rx={0.5}
          />
          {/* Shine/Reflection */}
          <rect 
            x={10.5 + pupilOffset.x} 
            y={13.5 + pupilOffset.y} 
            width={0.5} 
            height={0.5} 
            fill="white"
            opacity={0.7}
          />
           <rect 
            x={22.5 + pupilOffset.x} 
            y={13.5 + pupilOffset.y} 
            width={0.5} 
            height={0.5} 
            fill="white"
            opacity={0.7}
          />
        </g>
      )}
    </svg>
  );

  const animations: Record<CatState, TargetAndTransition> = {
    [CatState.IDLE]: { y: 0 },
    [CatState.SLEEPING]: { y: 0 },
    [CatState.HAPPY]: {
      y: [0, -20, 0, -10, 0],
      transition: { duration: 0.8, ease: "easeOut" }
    },
    [CatState.THINKING]: { rotate: [0, 1, -1, 0], transition: { repeat: Infinity, duration: 1.5 } },
    [CatState.TALKING]: { y: [0, -2, 0], transition: { repeat: Infinity, duration: 0.15 } },
    [CatState.SURPRISED]: { scale: [1, 1.05, 1], transition: { duration: 0.2 } },
    [CatState.ALERT]: {
      x: [0, -5, 5, -5, 5, -3, 3, 0],
      transition: { duration: 0.5, ease: "easeInOut" }
    },
  };

  return (
    <motion.div
      ref={catRef}
      className="relative cursor-pointer select-none"
      onClick={onClick}
      animate={animations[state]}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
    >
      {/* Emotes and Speech Bubbles */}
      <div className="absolute -top-14 left-1/2 -translate-x-1/2 h-14 w-48 flex items-end justify-center pointer-events-none z-50">
        <AnimatePresence mode="wait">
          {/* Speech bubble takes priority over emotes */}
          {speechBubble && (
            <motion.div 
              key="speech"
              initial={{ opacity: 0, y: 5, scale: 0.8 }} 
              animate={{ opacity: 1, y: 0, scale: 1 }} 
              exit={{ opacity: 0, y: -5, scale: 0.8 }}
              className="mb-1 px-3 py-1.5 bg-white border-2 border-slate-800 rounded-lg shadow-lg text-sm text-slate-800 font-bold whitespace-nowrap"
              style={{ 
                fontFamily: 'VT323, monospace',
                fontSize: '14px',
                maxWidth: '180px',
                textAlign: 'center',
              }}
            >
              {speechBubble}
              {/* Speech bubble tail */}
              <div 
                className="absolute left-1/2 -translate-x-1/2 -bottom-2 w-0 h-0"
                style={{
                  borderLeft: '6px solid transparent',
                  borderRight: '6px solid transparent',
                  borderTop: '8px solid #1e293b',
                }}
              />
              <div 
                className="absolute left-1/2 -translate-x-1/2 -bottom-1 w-0 h-0"
                style={{
                  borderLeft: '4px solid transparent',
                  borderRight: '4px solid transparent',
                  borderTop: '6px solid white',
                }}
              />
            </motion.div>
          )}

          {/* State-based emotes (only show when no speech bubble) */}
          {!speechBubble && state === CatState.THINKING && (
            <motion.div 
              key="think"
              initial={{ opacity: 0, y: 5 }} 
              animate={{ opacity: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.5 }}
              className="mb-2"
            >
                {renderGrid(CLOUD_FRAME, (c) => getEmoteColor(c, 'cloud'), 5)}
            </motion.div>
          )}

          {!speechBubble && state === CatState.HAPPY && (
            <motion.div 
              key="happy"
              initial={{ opacity: 0, scale: 0 }} 
              animate={{ opacity: 1, scale: 1 }} 
              exit={{ opacity: 0 }}
              className="mb-2"
            >
              {renderGrid(HEART_FRAME, (c) => getEmoteColor(c, 'heart'), 5)}
            </motion.div>
          )}

          {!speechBubble && state === CatState.SLEEPING && (
            <motion.div 
              key="sleep"
              initial={{ opacity: 0, x: -5 }} 
              animate={{ opacity: 1, x: 10, y: -10 }} 
              transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
              className="text-2xl font-bold text-slate-800 font-pixel mb-1"
              style={{ fontFamily: 'VT323' }} 
            >
              zZz
            </motion.div>
          )}

          {(!speechBubble && state === CatState.SURPRISED || state === CatState.ALERT) && (
            <motion.div
              key="surprised"
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1.2 }}
              exit={{ opacity: 0 }}
              className="mb-3"
            >
              {renderGrid(EXCLAMATION_FRAME, (c) => getEmoteColor(c, 'exclamation'), 5)}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Main Cat */}
      {renderGrid(blink || state === CatState.SLEEPING ? SLEEP_FRAME : IDLE_FRAME_32, getColor, 6)}
      
      {/* Shadow */}
      <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-32 h-3 bg-black/10 rounded-[50%] blur-sm -z-10" />
    </motion.div>
  );
};

export default PixelCat;