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
    const content = rawContent.substring(endIdx + thinkEndTag.length).trim();
    return { thinking, content };
  }

  // 情况2: 只有 </think> 没有 <think>（可能是流式传输丢失了开头）
  // 把 </think> 之前的内容都当作思考内容
  if (endIdx !== -1 && startIdx === -1) {
    const thinking = rawContent.substring(0, endIdx).trim();
    const content = rawContent.substring(endIdx + thinkEndTag.length).trim();
    return { thinking, content };
  }

  // 情况3: 只有 <think> 没有 </think>（思考还未结束）
  if (startIdx !== -1 && endIdx === -1) {
    const thinking = rawContent
      .substring(startIdx + thinkStartTag.length)
      .trim();
    return { thinking, content: "" };
  }

  // 情况4: 没有思考标签，全部作为正式内容
  return { thinking: "", content: rawContent.trim() };
}

// AI 辅助解析时间表达为结构化格式
async function parseTimeWithAI(
  timeExpression: string,
  apiUrl: string
): Promise<{ type: string; [key: string]: any } | null> {
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const currentInfo = {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    hour: now.getHours(),
    minute: now.getMinutes(),
    weekday: [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ][now.getDay()],
  };

  const tomorrowInfo = {
    year: tomorrow.getFullYear(),
    month: tomorrow.getMonth() + 1,
    day: tomorrow.getDate(),
  };

  const prompt = `TODAY: ${currentInfo.year}-${String(
    currentInfo.month
  ).padStart(2, "0")}-${String(currentInfo.day).padStart(2, "0")} ${String(
    currentInfo.hour
  ).padStart(2, "0")}:${String(currentInfo.minute).padStart(2, "0")} (${
    currentInfo.weekday
  })
TOMORROW: ${tomorrowInfo.year}-${String(tomorrowInfo.month).padStart(
    2,
    "0"
  )}-${String(tomorrowInfo.day).padStart(2, "0")}

Parse: "${timeExpression}"

Output JSON formats:
1. Relative: {"type":"duration","seconds":NUMBER}
2. Today's time: {"type":"today","hour":NUMBER,"minute":NUMBER}
3. Future date: {"type":"date","year":NUMBER,"month":NUMBER,"day":NUMBER,"hour":NUMBER,"minute":NUMBER}

Rules:
- Use 24-hour format (0-23)
- "tomorrow" means ${tomorrowInfo.year}-${tomorrowInfo.month}-${
    tomorrowInfo.day
  }
- PM times: add 12 to hour if hour < 12

Examples:
- "7pm" → {"type":"today","hour":19,"minute":0}
- "tomorrow 9am" → {"type":"date","year":${tomorrowInfo.year},"month":${
    tomorrowInfo.month
  },"day":${tomorrowInfo.day},"hour":9,"minute":0}
- "30 minutes" → {"type":"duration","seconds":1800}

JSON:`;

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        max_tokens: 100,
        messages: [{ role: "user", content: prompt }],
        stream: false,
      }),
    });

    if (!response.ok) return null;

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "";
    const jsonMatch = content.match(/\{[^}]+\}/);
    if (!jsonMatch) return null;

    return JSON.parse(jsonMatch[0]);
  } catch (error) {
    console.error("AI time parsing failed:", error);
    return null;
  }
}

// 将提醒时间（秒或绝对时间）解析为 delaySeconds
async function parseReminderDelay(
  raw: string,
  apiUrl: string
): Promise<number | undefined> {
  // 统一格式：去空白、全角冒号转半角
  const value = raw.replace(/：/g, ":").trim().toLowerCase();

  // 纯数字 -> 直接当作秒数
  if (/^\d+$/.test(value)) {
    return Math.max(0, parseInt(value, 10));
  }

  // 英文时间表达 (5 seconds, 10 minutes, 1 hour, etc.)
  const durationMatch = value.match(
    /^(\d+)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)$/i
  );
  if (durationMatch) {
    const num = parseInt(durationMatch[1], 10);
    const unit = durationMatch[2].toLowerCase();
    if (unit.startsWith("s")) return num; // seconds
    if (unit.startsWith("m")) return num * 60; // minutes
    if (unit.startsWith("h")) return num * 3600; // hours
  }

  // HH:mm 或 HH:mm:ss（支持 24h）
  const timeOfDayMatch = value.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (timeOfDayMatch) {
    const now = new Date();
    const target = new Date(now);
    target.setHours(
      parseInt(timeOfDayMatch[1], 10),
      parseInt(timeOfDayMatch[2], 10),
      parseInt(timeOfDayMatch[3] || "0", 10),
      0
    );
    // 如果时间已过，顺延到次日
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 1000));
  }

  // 自然语言时间（如 “10点53”, “10点半”, “下午3点”, “明天10点”）
  const dayOffset = /后天/.test(value) ? 2 : /明天/.test(value) ? 1 : 0;

  const isPM = /(下午|傍晚|晚上|夜里|晚间|pm|中午)/i.test(value);
  const isAM = /(上午|早上|清晨|am)/i.test(value);

  const naturalMatch = value.match(
    /(\d{1,2})点(?:(\d{1,2})分?)?(半|一刻|三刻)?/
  );
  if (naturalMatch) {
    let hour = parseInt(naturalMatch[1], 10);
    let minute = 0;

    if (naturalMatch[3]) {
      if (naturalMatch[3] === "半") minute = 30;
      else if (naturalMatch[3] === "一刻") minute = 15;
      else if (naturalMatch[3] === "三刻") minute = 45;
    } else if (naturalMatch[2]) {
      minute = parseInt(naturalMatch[2], 10);
    }

    if (isPM && hour < 12) hour += 12;
    if (isAM && hour === 12) hour = 0;

    if (hour >= 0 && hour < 24 && minute >= 0 && minute < 60) {
      const now = new Date();
      const target = new Date(now);
      target.setDate(target.getDate() + dayOffset);
      target.setHours(hour, minute, 0, 0);

      if (target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }
      return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 1000));
    }
  }

  // 绝对时间（Date 可解析的字符串）
  const asDate = new Date(value);
  if (!isNaN(asDate.getTime())) {
    return Math.max(0, Math.ceil((asDate.getTime() - Date.now()) / 1000));
  }

  // 无法解析
  return undefined;
}

// 解析提醒命令 - 支持多种格式
async function parseReminder(
  text: string,
  apiUrl: string
): Promise<{
  cleanText: string;
  reminder?: { task: string; delaySeconds: number };
}> {
  // 支持多种格式:
  // 1. [[REMINDER|Task|Time]]
  // 2. [REMINDER|Task|Time]
  // 3. | REMINDER | Task | Time |
  // 4. REMINDER: Task | Time

  const patterns = [
    // [[REMINDER|Task|Time]] 标准格式
    /\[\[REMINDER\s*[|:]\s*(.*?)\s*\|\s*(.*?)\s*\]\]/i,
    // [REMINDER|Task|Time] 单括号
    /\[REMINDER\s*[|:]\s*(.*?)\s*\|\s*(.*?)\s*\]/i,
    // | REMINDER | Task | Time | 管道分隔
    /\|\s*REMINDER\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|/i,
    // REMINDER: Task | Time 或 REMINDER: Task @ Time
    /REMINDER\s*[:：]\s*(.*?)\s*[|@]\s*(.+)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const task = match[1].trim();
      const timeStr = match[2].trim();

      if (!task || !timeStr) continue;

      console.log("[parseReminder] Found reminder:", { task, timeStr });
      const delaySeconds = await parseReminderDelay(timeStr, apiUrl);
      console.log("[parseReminder] Parsed delay:", delaySeconds);

      // Always remove the REMINDER tag from display text
      const cleanText = text.replace(pattern, "").trim();

      if (delaySeconds !== undefined && delaySeconds > 0) {
        return {
          cleanText: cleanText || "Done! ✓",
          reminder: {
            task,
            delaySeconds,
          },
        };
      } else {
        // Time parsing failed, but still remove the tag
        console.warn("[parseReminder] Failed to parse time:", timeStr);
        return {
          cleanText: cleanText || `Couldn't parse time: "${timeStr}"`,
        };
      }
    }
  }

  return { cleanText: text };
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
    const userMessage = disableThinking ? `${message} \\no_think` : message;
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
        fullContent += content;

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
          mainContent = fullContent;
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
          text: cleanText || "Meow? (Empty response)",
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
    const userMessage = disableThinking ? `${message} \\no_think` : message;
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
        text: cleanText || "Meow? (Empty response)",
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
    const speechPrompt = `You are a cute pixel cat. React to: "${actionContext}"

Reply with EXACTLY ONE short phrase (2-5 words).

DO NOT list multiple options. DO NOT use line breaks. Just ONE phrase. /no_think`;

    const messages = [{ role: "user", content: speechPrompt }];

    const requestBody = JSON.stringify({
      max_tokens: 32,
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

      // Clean up response: remove quotes, trim, remove newlines
      let speech = content
        .replace(/^["']|["']$/g, "")
        .replace(/\n/g, " ")
        .trim();

      console.log("[QuickSpeech] Processed Speech:", speech);

      // Limit to reasonable length for speech bubble
      if (speech.length > 25) {
        speech = speech.substring(0, 22) + "...";
      }

      return speech || "";
    } catch (error) {
      console.error("Quick speech error:", error);
      return "";
    }
  }
}

export const llmService = new LlmService();
