import { AppSettings } from "../types";
import { DEFAULT_SYSTEM_PROMPT, isElectron } from "../constants/defaults";

export interface ChatResponse {
  text: string;
  thinking?: string;
  reminder?: {
    task: string;
    delaySeconds: number;
  };
}

export interface StreamCallbacks {
  onThinkingStart?: () => void;
  onThinkingUpdate?: (content: string) => void;
  onThinkingEnd?: () => void;
  onContentStart?: () => void;
  onContentUpdate?: (content: string) => void;
  onComplete?: (response: ChatResponse) => void;
  onError?: (error: string) => void;
}

// 解析思考内容和正式回复
function parseThinkingAndContent(rawContent: string): {
  thinking: string;
  content: string;
} {
  // 格式: <think>思考内容</think>正式回复
  const thinkStartTag = "<think>";
  const thinkEndTag = "</think>";

  const startIdx = rawContent.indexOf(thinkStartTag);
  const endIdx = rawContent.indexOf(thinkEndTag);

  // 情况1: 有完整的 <think>...</think> 标签
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const thinking = rawContent
      .substring(startIdx + thinkStartTag.length, endIdx)
      .trim();
    const content = cleanSpecialTokens(rawContent.substring(endIdx + thinkEndTag.length));
    return { thinking, content: content.trim() };
  }

  // 情况2: 只有 </think> 没有 <think>（可能是流式传输丢失了开头）
  // 把 </think> 之前的内容都当作思考内容
  if (endIdx !== -1 && startIdx === -1) {
    const thinking = rawContent.substring(0, endIdx).trim();
    const content = cleanSpecialTokens(rawContent.substring(endIdx + thinkEndTag.length));
    return { thinking, content: content.trim() };
  }

  // 情况3: 只有 <think> 没有 </think>（思考还未结束）
  if (startIdx !== -1 && endIdx === -1) {
    const thinking = rawContent
      .substring(startIdx + thinkStartTag.length)
      .trim();
    return { thinking, content: "" };
  }

  // 情况4: 没有思考标签，全部作为正式内容
  const cleanContent = cleanSpecialTokens(rawContent);
  return { thinking: "", content: cleanContent.trim() };
}

// 清理特殊标记 token
function cleanSpecialTokens(text: string): string {
  return text
    .replace(/<\|im_start\|>/gi, '')
    .replace(/<\|im_end\|>/gi, '')
    .replace(/<\|endoftext\|>/gi, '')
    .replace(/<\|im_sep\|>/gi, '')
    .replace(/<\|(assistant|user|system)\|>/gi, '');
}


// 解析绝对时间字符串 YYYY-MM-DD HH:MM
function parseAbsoluteTime(timeStr: string): Date | null {
  // 支持格式: YYYY-MM-DD HH:MM 或 YYYY-MM-DD HH:MM:SS
  const match = timeStr.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);

  if (!match) {
    // 尝试更宽松的解析
    const date = new Date(timeStr);
    return isNaN(date.getTime()) ? null : date;
  }

  const [, year, month, day, hour, minute, second = "0"] = match;
  const date = new Date(
    parseInt(year),
    parseInt(month) - 1, // JS 月份从 0 开始
    parseInt(day),
    parseInt(hour),
    parseInt(minute),
    parseInt(second)
  );

  return isNaN(date.getTime()) ? null : date;
}

// 解析提醒命令 - 支持 DELAY 和 AT 两种格式
async function parseReminder(
  text: string,
  _apiUrl: string
): Promise<{
  cleanText: string;
  reminder?: { task: string; delaySeconds: number };
}> {
  // 匹配 [[REMINDER|Task|TimeSpec]]
  const pattern = /\[\[REMINDER\s*\|\s*(.*?)\s*\|\s*(DELAY|AT)\s*:\s*(.*?)\s*\]\]/i;
  const match = text.match(pattern);

  if (!match) {
    // 尝试匹配旧格式并清理
    const legacyPattern = /\[\[REMINDER\s*\|.*?\]\]/gi;
    const cleanText = text.replace(legacyPattern, "").trim();
    return { cleanText: cleanText || text };
  }

  const task = match[1].trim();
  const timeType = match[2].toUpperCase();
  const timeValue = match[3].trim();
  const cleanText = text.replace(pattern, "").trim();

  if (!task) {
    return { cleanText: cleanText || text };
  }

  let delaySeconds: number | undefined;

  if (timeType === "DELAY") {
    // DELAY:秒数 - 直接使用
    delaySeconds = parseInt(timeValue, 10);
    if (isNaN(delaySeconds) || delaySeconds <= 0) {
      console.warn("[parseReminder] Invalid DELAY value:", timeValue);
      return { cleanText: cleanText || text };
    }
  } else if (timeType === "AT") {
    // AT:YYYY-MM-DD HH:MM - 计算到目标时间的秒数
    const targetTime = parseAbsoluteTime(timeValue);
    if (!targetTime) {
      console.warn("[parseReminder] Invalid AT value:", timeValue);
      return { cleanText: cleanText || text };
    }

    const now = Date.now();
    // 向上取整到下一分钟，避免显示误差
    delaySeconds = Math.ceil((targetTime.getTime() - now) / 1000 / 60) * 60;

    // 如果时间已过，返回错误
    if (delaySeconds <= 0) {
      console.warn("[parseReminder] Target time is in the past:", timeValue);
      return { cleanText: cleanText || `(Time already passed: ${timeValue})` };
    }
  }

  if (delaySeconds && delaySeconds > 0) {
    console.log("[parseReminder] Success:", { task, timeType, timeValue, delaySeconds });
    return {
      cleanText: cleanText || "Done! ✓",
      reminder: { task, delaySeconds },
    };
  }

  return { cleanText: cleanText || text };
}

class LlmService {
  private history: { role: string; content: string }[] = [];
  private cleanupFns: (() => void)[] = [];

  public clearHistory() {
    this.history = [];
  }

  private cleanup() {
    this.cleanupFns.forEach((fn) => fn());
    this.cleanupFns = [];
  }

  public abortStream() {
    if (isElectron && window.electronAPI?.abortStream) {
      window.electronAPI.abortStream();
    }
    // 移除最近一次未完成请求的用户消息，避免污染历史
    const last = this.history[this.history.length - 1];
    if (last?.role === "user") {
      this.history.pop();
    }
    this.cleanup();
  }

  public async sendMessageStream(
    message: string,
    settings: AppSettings,
    callbacks: StreamCallbacks
  ): Promise<void> {
    const { apiUrl, systemPrompt, disableThinking } = settings;
    const finalSystemPrompt = systemPrompt || DEFAULT_SYSTEM_PROMPT;

    // Add user message to history (without time)
    const userMessage = disableThinking ? `${message} \no_think` : message;
    this.history.push({ role: "user", content: userMessage });

    // Add current time only to the current request
    const now = new Date();
    const timeInfo = `[Current time: ${now.getFullYear()}-${String(
      now.getMonth() + 1
    ).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(
      now.getHours()
    ).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}]`;

    // Prepare messages with time info only for this request
    const messagesWithTime = [...this.history];
    const lastMessage = messagesWithTime[messagesWithTime.length - 1];
    if (lastMessage) {
      lastMessage.content = `${timeInfo}\n${lastMessage.content}`;
    }

    const messages = [
      ...(finalSystemPrompt
        ? [{ role: "system", content: finalSystemPrompt }]
        : []),
      ...messagesWithTime,
    ];

    const requestBody = JSON.stringify({
      max_tokens: 1024,
      messages: messages,
      stream: true,
      // temperature: 0.7, // Removed to match working curl request, rely on server default
    });

    // 清理之前的监听器
    this.cleanup();

    if (isElectron && window.electronAPI) {
      // 使用 Electron 流式 API
      let fullContent = "";
      let isInThinking = false;
      let thinkingContent = "";
      let mainContent = "";
      let thinkingStarted = false;
      let thinkingEnded = false;
      let contentStarted = false;

      const unsubChunk = window.electronAPI.onStreamChunk(({ content }) => {
        // 先清理特殊 token，避免干扰思考标签检测
        const cleanedContent = cleanSpecialTokens(content);
        fullContent += cleanedContent;

        const hasStartTag = fullContent.includes("<think>");
        const hasEndTag = fullContent.includes("</think>");

        // 检测是否进入思考状态
        if (!thinkingStarted && !thinkingEnded) {
          // 情况1: 有 <think> 标签
          if (hasStartTag) {
            thinkingStarted = true;
            isInThinking = true;
            callbacks.onThinkingStart?.();
          }
          // 情况2: 没有 <think> 但有 </think>（开头丢失）
          // 把 </think> 之前的内容当作思考
          else if (hasEndTag) {
            thinkingStarted = true;
            thinkingEnded = true;
            const { thinking, content: mainText } =
              parseThinkingAndContent(fullContent);
            thinkingContent = thinking;
            mainContent = mainText;
            callbacks.onThinkingStart?.();
            if (thinkingContent) {
              callbacks.onThinkingUpdate?.(thinkingContent);
            }
            callbacks.onThinkingEnd?.();
            if (mainContent) {
              contentStarted = true;
              callbacks.onContentStart?.();
              callbacks.onContentUpdate?.(mainContent);
            }
          }
        }

        if (isInThinking && !thinkingEnded) {
          // 检查是否结束思考
          if (hasEndTag) {
            isInThinking = false;
            thinkingEnded = true;
            const { thinking, content: mainText } =
              parseThinkingAndContent(fullContent);
            thinkingContent = thinking;
            mainContent = mainText;
            callbacks.onThinkingEnd?.();
            if (mainContent) {
              contentStarted = true;
              callbacks.onContentStart?.();
              callbacks.onContentUpdate?.(mainContent);
            }
          } else {
            // 还在思考中，提取当前思考内容
            const startIdx = fullContent.indexOf("<think>");
            if (startIdx !== -1) {
              thinkingContent = fullContent.substring(startIdx + 7).trim();
            } else {
              thinkingContent = fullContent.trim();
            }
            callbacks.onThinkingUpdate?.(thinkingContent);
          }
        } else if (thinkingEnded) {
          // 思考已结束，更新主内容
          const { content: mainText } = parseThinkingAndContent(fullContent);
          if (mainText !== mainContent) {
            mainContent = mainText;
            if (!contentStarted && mainContent) {
              contentStarted = true;
              callbacks.onContentStart?.();
            }
            callbacks.onContentUpdate?.(mainContent);
          }
        } else if (!thinkingStarted && !hasStartTag && !hasEndTag) {
          // 没有任何思考标签的情况，直接输出内容
          mainContent = cleanSpecialTokens(fullContent);
          if (!contentStarted && mainContent) {
            contentStarted = true;
            callbacks.onContentStart?.();
          }
          callbacks.onContentUpdate?.(mainContent);
        }
      });

      const unsubDone = window.electronAPI.onStreamDone(async () => {
        const { thinking, content } = parseThinkingAndContent(fullContent);
        const { cleanText, reminder } = await parseReminder(content, apiUrl);

        // 添加到历史
        this.history.push({ role: "assistant", content: fullContent });

        callbacks.onComplete?.({
          text: cleanSpecialTokens(cleanText) || "Meow? (Empty response)",
          thinking: thinking || undefined,
          reminder,
        });

        this.cleanup();
      });

      const unsubError = window.electronAPI.onStreamError(({ error }) => {
        this.history.pop(); // 移除失败的用户消息
        callbacks.onError?.(error);
        this.cleanup();
      });

      this.cleanupFns = [unsubChunk, unsubDone, unsubError];

      // 发起流式请求
      await window.electronAPI.fetchStream(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: requestBody,
      });
    } else {
      // 非 Electron 环境：降级为非流式
      try {
        const response = await this.sendMessage(message, settings);
        if (response.thinking) {
          callbacks.onThinkingStart?.();
          callbacks.onThinkingUpdate?.(response.thinking);
          callbacks.onThinkingEnd?.();
        }
        callbacks.onContentStart?.();
        callbacks.onContentUpdate?.(response.text);
        callbacks.onComplete?.(response);
      } catch (error) {
        callbacks.onError?.(
          error instanceof Error ? error.message : "Unknown error"
        );
      }
    }
  }

  // 保留非流式方法作为降级
  public async sendMessage(
    message: string,
    settings: AppSettings
  ): Promise<ChatResponse> {
    const { apiUrl, systemPrompt, disableThinking } = settings;
    const finalSystemPrompt = systemPrompt || DEFAULT_SYSTEM_PROMPT;

    // Add user message to history (without time)
    const userMessage = disableThinking ? `${message} \no_think` : message;
    this.history.push({ role: "user", content: userMessage });

    // Add current time only to the current request
    const now = new Date();
    const timeInfo = `[Current time: ${now.getFullYear()}-${String(
      now.getMonth() + 1
    ).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(
      now.getHours()
    ).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}]`;

    // Prepare messages with time info only for this request
    const messagesWithTime = [...this.history];
    const lastMessage = messagesWithTime[messagesWithTime.length - 1];
    if (lastMessage) {
      lastMessage.content = `${timeInfo}\n${lastMessage.content}`;
    }

    const messages = [
      ...(finalSystemPrompt
        ? [{ role: "system", content: finalSystemPrompt }]
        : []),
      ...messagesWithTime,
    ];

    const requestBody = JSON.stringify({
      max_tokens: 1024,
      messages: messages,
      stream: false,
      // temperature: 0.7, // Removed to match working curl request
    });

    try {
      let data: { choices?: { message?: { content?: string } }[] };

      if (isElectron && window.electronAPI?.fetchApi) {
        const result = await window.electronAPI.fetchApi(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestBody,
        });

        if (!result.ok) {
          throw new Error(
            `API Error ${result.status}: ${result.error || "Unknown error"}`
          );
        }
        data = result.data as typeof data;
      } else {
        const res = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestBody,
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => res.statusText);
          throw new Error(`API Error ${res.status}: ${errText}`);
        }
        data = await res.json();
      }

      const rawContent = data.choices?.[0]?.message?.content || "";
      const { thinking, content } = parseThinkingAndContent(rawContent);
      const { cleanText, reminder } = await parseReminder(content, apiUrl);

      this.history.push({ role: "assistant", content: rawContent });

      return {
        text: cleanSpecialTokens(cleanText) || "Meow? (Empty response)",
        thinking: thinking || undefined,
        reminder,
      };
    } catch (error) {
      console.error("LLM Service Error:", error);
      this.history.pop();
      return {
        text: `Hiss! (API Connection Failed: ${
          error instanceof Error ? error.message : "Unknown error"
        })`,
      };
    }
  }

  /**
   * Generate a quick one-off speech for the cat (e.g., reactions, idle chatter)
   * Does NOT pollute chat history, uses /no_think for fast response
   */
  public async generateQuickSpeech(
    actionContext: string,
    settings: AppSettings
  ): Promise<string> {
    const { apiUrl } = settings;

    // Ultra-concise prompt for short reactions only
    const speechPrompt = `${actionContext}

React as a cute pixel cat. Output ONLY in this format:
[[SPEECH|your reaction here]]

Examples:
"User added task: Learn React" → [[SPEECH|React? Cool choice! 🐾]]
"User completed task: Homework" → [[SPEECH|Homework done! Proud of you~]]
"User is petting the cat" → [[SPEECH|Purrr~ Love you! ♡]]

Rules:
- Max 12 words
- Speak to user directly (use "you", NOT "the user")
- Reference what they did
- NO explanations, NO thinking, just [[SPEECH|...]]

\no_think`;

    const messages = [{ role: "user", content: speechPrompt }];

    const requestBody = JSON.stringify({
      max_tokens: 128, // Enough tokens to output complete [[SPEECH|...]] format
      messages: messages,
      stream: false,
      // temperature: 0.7, // Removed to match working curl request
    });

    try {
      let data: { choices?: { message?: { content?: string } }[] };

      if (isElectron && window.electronAPI?.fetchApi) {
        const result = await window.electronAPI.fetchApi(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestBody,
        });

        if (!result.ok) {
          console.error("Quick speech API error:", result.error);
          return "";
        }
        data = result.data as typeof data;
      } else {
        const res = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestBody,
        });

        if (!res.ok) {
          console.error("Quick speech fetch error");
          return "";
        }
        data = await res.json();
      }

      const rawContent = data.choices?.[0]?.message?.content || "";
      console.log("[QuickSpeech] API Response:", data);
      console.log("[QuickSpeech] Raw Content:", rawContent);

      // Extract only content after </think> tag
      const { content } = parseThinkingAndContent(rawContent);

      // Parse [[SPEECH|...]] format
      const speechPattern = /\[\[SPEECH\s*\|\s*(.*?)\s*\]\]/i;
      const match = content.match(speechPattern);

      let speech = "";
      if (match && match[1]) {
        // Successfully extracted from [[SPEECH|...]] format
        speech = match[1].trim();
      } else {
        // Fallback: clean up raw content
        speech = content
          .replace(/^["']|["']$/g, "")
          .replace(/\n/g, " ")
          .trim();
      }

      console.log("[QuickSpeech] Processed Speech:", speech);

      // Limit to reasonable length for speech bubble
      if (speech.length > 30) {
        speech = speech.substring(0, 27) + "...";
      }

      return speech || "";
    } catch (error) {
      console.error("Quick speech error:", error);
      return "";
    }
  }
}

export const llmService = new LlmService();
