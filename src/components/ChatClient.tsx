"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Menu, Bell, ThumbsUp, ThumbsDown, RotateCcw, Scissors, Briefcase, Copy, Check } from "lucide-react";
import { useSidebar } from "@/components/SidebarContext";
import { useDisplaySettings } from "@/components/DisplaySettingsContext";
import {
  parseReminderFromMessage,
  addEvent,
  relativeLabel,
  formatTime,
} from "@/lib/calendar";

type MsgMeta = {
  model?: string;
  tokens?: number;
  estimated?: boolean;
  durationMs?: number;
  timestamp?: string;
};

type Msg = {
  role: "user" | "assistant";
  content: string;
  meta?: MsgMeta;
};

export default function ChatClient({
  conversationId,
  title: initialTitle,
  initialMessages,
  defaultModel,
}: {
  conversationId: number | null;
  title: string;
  initialMessages: Msg[];
  defaultModel: string;
}) {
  const router = useRouter();
  const { toggle } = useSidebar();
  const [convId, setConvId] = useState<number | null>(conversationId);
  const [title, setTitle] = useState(initialTitle);
  const [messages, setMessages] = useState<Msg[]>(initialMessages);
  const [input, setInput] = useState("");
  const [model, setModel] = useState(defaultModel);
  const { s: display } = useDisplaySettings();
  const [thinking, setThinking] = useState(() => {
    if (typeof window !== "undefined")
      return localStorage.getItem("zeroarc.thinking") === "true";
    return false;
  });
  const [busy, setBusy] = useState(false);
  const [memHint, setMemHint] = useState("");
  const [reminderHint, setReminderHint] = useState("");
  const [reactions, setReactions] = useState<Record<number, "up" | "down">>({});
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  function scrollToBottom() {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: "smooth",
      });
    });
  }
  useEffect(scrollToBottom, [messages]);

  function autoGrow() {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 160) + "px";
  }

  async function send(overrideText?: string) {
    const text = (overrideText !== undefined ? overrideText : input).trim();
    if (!text || busy) return;
    setBusy(true);
    setMemHint("");
    setReminderHint("");
    if (overrideText === undefined) {
      setInput("");
      if (taRef.current) taRef.current.style.height = "auto";
    }

    const startTime = performance.now();
    const next: Msg[] = [
      ...messages,
      { role: "user" as const, content: text },
      { role: "assistant" as const, content: "" },
    ];
    setMessages(next);
    const aiIdx = next.length - 1;

    let acc = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: convId, message: text, model }),
      });
      if (!res.ok || !res.body) {
        const err = await res.text().catch(() => "Failed");
        updateMsg(aiIdx, `⚠ ${err}`, {
          model,
          durationMs: performance.now() - startTime,
        });
        setBusy(false);
        return;
      }

      const createdId = res.headers.get("X-Conversation-Id");
      if (createdId && !convId) {
        const id = Number(createdId);
        setConvId(id);
        setTitle(text.length > 50 ? text.slice(0, 50) + "…" : text);
        window.history.replaceState(null, "", `/chat/${id}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        updateMsg(aiIdx, acc);
      }
    } catch {
      updateMsg(aiIdx, `⚠ Connection error`, {
        model,
        durationMs: performance.now() - startTime,
      });
    } finally {
      const duration = performance.now() - startTime;
      const tokens = Math.ceil(acc.length / 4);
      updateMsg(aiIdx, acc || "⚠ No response", {
        model: model === "deepseek-reasoner" ? "DeepSeek R1" : "DeepSeek V3",
        tokens,
        estimated: true,
        durationMs: duration,
        timestamp: new Date().toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }),
      });
      setBusy(false);
      router.refresh();
      if (convId) extractMemory();
      maybeCreateReminder(text);
    }
  }

  async function regenerate(msgIdx: number) {
    const userMsg = messages[msgIdx - 1];
    if (!userMsg || userMsg.role !== "user" || busy) return;
    setBusy(true);
    // Reset the assistant slot to loading
    setMessages((prev) => {
      const c = [...prev];
      c[msgIdx] = { ...c[msgIdx], content: "", meta: undefined };
      return c;
    });

    const startTime = performance.now();
    let acc = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: convId,
          message: userMsg.content,
          model,
        }),
      });
      if (res.ok && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          updateMsg(msgIdx, acc);
        }
      }
    } catch {}
    finally {
      const duration = performance.now() - startTime;
      updateMsg(msgIdx, acc || "⚠ No response", {
        model: model === "deepseek-reasoner" ? "DeepSeek R1" : "DeepSeek V3",
        tokens: Math.ceil(acc.length / 4),
        estimated: true,
        durationMs: duration,
        timestamp: new Date().toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }),
      });
      setBusy(false);
      router.refresh();
    }
  }

  function react(idx: number, val: "up" | "down") {
    setReactions((prev) => ({
      ...prev,
      [idx]: prev[idx] === val ? (undefined as any) : val,
    }));
  }

  async function copyMsg(content: string, idx: number) {
    await navigator.clipboard.writeText(content);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  }

  function updateMsg(idx: number, content: string, meta?: MsgMeta) {
    setMessages((prev) => {
      const c = [...prev];
      c[idx] = { ...c[idx], content, meta: meta || c[idx].meta };
      return c;
    });
  }

  function maybeCreateReminder(userText: string) {
    const parsed = parseReminderFromMessage(userText);
    if (!parsed) return;
    addEvent(parsed);
    const when = relativeLabel(parsed.date);
    const at = parsed.time ? " · " + formatTime(parsed.time) : "";
    setReminderHint(`Reminder set — ${parsed.title} (${when}${at})`);
    setTimeout(() => setReminderHint(""), 8000);
  }

  async function extractMemory() {
    try {
      const r = await fetch("/api/memory/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: convId }),
      }).then((x) => x.json());
      if (r.saved?.length) {
        setMemHint(`Remembered: ${r.saved.join(" · ")}`);
        setTimeout(() => setMemHint(""), 6000);
      }
    } catch {}
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  async function deleteChat() {
    if (!convId) return;
    if (!confirm("Delete this chat?")) return;
    await fetch(`/api/conversations/${convId}`, { method: "DELETE" });
    router.push("/");
  }

  function toggleThinking() {
    const next = !thinking;
    setThinking(next);
    localStorage.setItem("zeroarc.thinking", String(next));
  }

  function formatDuration(ms: number): string {
    if (ms < 1000) return `${Math.round(ms)}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
  }

  const widthMap = { wide: "1000px", normal: "760px", narrow: "560px" } as const;
  const chatStyle = {
    "--chat-max-width": widthMap[display.width],
  } as React.CSSProperties;

  return (
    <div className="chat-wrap" data-density={display.density} style={chatStyle}>
      {/* Header — title + delete only */}
      <div className="chat-header">
        <button
          className="btn icon mobile-menu-btn"
          onClick={toggle}
          aria-label="Open sidebar"
        >
          <Menu size={18} />
        </button>
        <strong
          style={{
            flex: 1,
            fontSize: 15,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {title}
        </strong>
        {convId && (
          <button
            className="btn danger"
            onClick={deleteChat}
            style={{ padding: "6px 10px", fontSize: 13 }}
          >
            Delete
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="chat-scroll" ref={scrollRef}>
        <div className="chat-inner">
          {messages.length === 0 && (
            <p className="muted" style={{ textAlign: "center", marginTop: 40 }}>
              Say hi — ZeroArc remembers what matters across chats.
            </p>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>
              <div className="bubble">
                {m.role === "assistant" ? (
                  m.content ? (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {m.content}
                    </ReactMarkdown>
                  ) : busy && i === messages.length - 1 ? (
                    <span className="thinking-dots">
                      <span>.</span>
                      <span>.</span>
                      <span>.</span>
                    </span>
                  ) : (
                    <span className="muted">…</span>
                  )
                ) : (
                  m.content
                )}
                {m.meta && m.role === "assistant" && m.content && (
                  <div className="msg-meta">
                    {m.meta.model} · {m.meta.estimated ? "~" : ""}
                    {m.meta.tokens} tokens ·{" "}
                    {m.meta.durationMs ? formatDuration(m.meta.durationMs) : ""}
                    {m.meta.timestamp ? ` · ${m.meta.timestamp}` : ""}
                  </div>
                )}
              </div>

              {/* Action bar — only on completed assistant messages */}
              {m.role === "assistant" && m.content && !(busy && i === messages.length - 1) && (
                <div className="msg-actions">
                  <button
                    className={`msg-react-btn${reactions[i] === "up" ? " active" : ""}`}
                    onClick={() => react(i, "up")}
                    title="Good response"
                  >
                    <ThumbsUp size={13} />
                  </button>
                  <button
                    className={`msg-react-btn${reactions[i] === "down" ? " active" : ""}`}
                    onClick={() => react(i, "down")}
                    title="Bad response"
                  >
                    <ThumbsDown size={13} />
                  </button>
                  <div className="msg-actions-divider" />
                  <button
                    className="msg-action-btn"
                    onClick={() => copyMsg(m.content, i)}
                    title="Copy"
                  >
                    {copiedIdx === i ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedIdx === i ? "Copied" : "Copy"}</span>
                  </button>
                  <button
                    className="msg-action-btn"
                    onClick={() => regenerate(i)}
                    disabled={busy}
                    title="Regenerate"
                  >
                    <RotateCcw size={12} />
                    <span>Retry</span>
                  </button>
                  <button
                    className="msg-action-btn"
                    onClick={() => send("Please shorten your previous response to be more concise, keeping only the key points.")}
                    disabled={busy}
                    title="Shorten"
                  >
                    <Scissors size={12} />
                    <span>Shorten</span>
                  </button>
                  <button
                    className="msg-action-btn"
                    onClick={() => send("Please rewrite your previous response in a more professional, formal tone.")}
                    disabled={busy}
                    title="Professional"
                  >
                    <Briefcase size={12} />
                    <span>Professional</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {reminderHint && (
        <div className="memhint reminder-hint">
          <Bell size={14} /> {reminderHint}
        </div>
      )}
      {memHint && <div className="memhint">{memHint}</div>}

      {/* Composer — model + think inside */}
      <div className="chat-composer-shell">
        <div className="chat-composer">
          <textarea
            ref={taRef}
            className="chat-input"
            rows={1}
            placeholder="Message ZeroArc…"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              autoGrow();
            }}
            onKeyDown={onKeyDown}
          />
          <div className="composer-footer">
            <div className="composer-left">
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="composer-model-select"
              >
                <option value="deepseek-chat">DeepSeek V3</option>
                <option value="deepseek-reasoner">DeepSeek R1</option>
              </select>
              <label className="think-toggle" title="Thinking mode">
                <span className="think-label">Think</span>
                <span
                  className={`think-track${thinking ? " on" : ""}`}
                  onClick={toggleThinking}
                >
                  <span className="think-knob" />
                </span>
              </label>
            </div>
            <button
              className="send-btn"
              onClick={() => send()}
              disabled={busy || !input.trim()}
            >
              {busy ? "…" : "Send"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
