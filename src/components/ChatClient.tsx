"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Menu, Bell } from "lucide-react";
import { useSidebar } from "@/components/SidebarContext";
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
  const [thinking, setThinking] = useState(() => {
    if (typeof window !== "undefined")
      return localStorage.getItem("zeroarc.thinking") === "true";
    return false;
  });
  const [busy, setBusy] = useState(false);
  const [memHint, setMemHint] = useState("");
  const [reminderHint, setReminderHint] = useState("");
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

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setBusy(true);
    setMemHint("");
    setReminderHint("");
    setInput("");
    if (taRef.current) taRef.current.style.height = "auto";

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
    } catch (e) {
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

  return (
    <div className="chat-wrap">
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
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          style={{ width: "auto", padding: "6px 8px", fontSize: 13 }}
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

      <div className="composer">
        <div className="grow">
          <textarea
            ref={taRef}
            rows={1}
            placeholder="Message ZeroArc…"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              autoGrow();
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <button className="btn" onClick={send} disabled={busy || !input.trim()}>
          {busy ? "…" : "Send"}
        </button>
      </div>
    </div>
  );
}
