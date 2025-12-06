import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ChevronUp, Brain } from "lucide-react";
import { Message } from "../types";

interface ChatBubbleProps {
  message: Message;
}

const ChatBubble: React.FC<ChatBubbleProps> = ({ message }) => {
  const isUser = message.role === "user";
  const [showThinking, setShowThinking] = useState(false);
  const hasThinking =
    !isUser && message.thinking && message.thinking.trim().length > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className={`flex w-full mb-4 ${isUser ? "justify-end" : "justify-start"}`}
    >
      <div
        className={`
          max-w-[80%] p-3 rounded-2xl relative shadow-sm border-2
          ${
            isUser
              ? "bg-blue-100 border-blue-200 text-blue-900 rounded-tr-none"
              : "bg-white border-orange-200 text-slate-800 rounded-tl-none"
          }
        `}
      >
        {/* Thinking section */}
        {hasThinking && (
          <div className="mb-2">
            <button
              onClick={() => setShowThinking(!showThinking)}
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 transition-colors"
            >
              <Brain size={12} className="opacity-80" />
              <span>Thinking</span>
              {showThinking ? (
                <ChevronUp size={12} />
              ) : (
                <ChevronDown size={12} />
              )}
            </button>
            <AnimatePresence>
              {showThinking && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden"
                >
                  <div className="mt-2 p-2 bg-slate-100 rounded-lg text-xs text-slate-600 border border-slate-200 max-h-32 overflow-y-auto">
                    <pre className="whitespace-pre-wrap font-mono break-all">
                      {message.thinking}
                    </pre>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        <p className="text-lg leading-tight whitespace-pre-wrap break-words break-all">
          {message.text}
        </p>
        <span className="text-[10px] opacity-50 block text-right mt-1">
          {new Date(message.timestamp).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      </div>
    </motion.div>
  );
};

export default ChatBubble;
