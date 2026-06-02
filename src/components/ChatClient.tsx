"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useSidebar } from "@/components/SidebarContext";

type Msg = { role: "user" | "assistant"; content: string };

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
  const [busy, setBusy] = useState(false);
  const [memHint, setMemHint] = useState("");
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
    setInput("");
    if (taRef.current) taRef.current.style.height = "auto";

    const next: Msg[] = [
      ...messages,
      { role: "user", content: text },
      { role: "assistant", content: "" },
    ];
    setMessages(next);
    const assistantIndex = next.length - 1;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: convId, message: text, model }),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => "Request failed");
        updateAssistant(assistantIndex, `⚠️ ${errText}`);
        setBusy(false);
        return;
      }

      const createdId = res.headers.get("X-Conversation-Id");
      if (createdId && !convId) {
        const id = Number(createdId);
        setConvId(id);
        const newTitle = text.length > 50 ? text.slice(0, 50) + "…" : text;
        setTitle(newTitle);
        window.history.replaceState(null, "", `/chat/${id}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        updateAssistant(assistantIndex, acc);
      }
    } catch (e) {
      updateAssistant(assistantIndex, `⚠️ Connection error: ${String(e)}`);
    } finally {
      setBusy(false);
      router.refresh();
      if (convId) extractMemory();
    }
  }

  function updateAssistant(index: number, content: string) {
    setMessages((prev) => {
      const copy = [...prev];
      copy[index] = { role: "assistant", content };
      return copy;
    });
  }

  async function extractMemory() {
    try {
      const r = await fetch("/api/memory/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: convId }),
      }).then((x) => x.json());
      if (r.saved && r.saved.length > 0) {
        setMemHint(`🧠 Remembered: ${r.saved.join(" · ")}`);
        setTimeout(() => setMemHint(""), 6000);
      }
    } catch {
      /* memory is best-effort */
    }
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

  return (
    <div className="chat-wrap">
      <div className="chat-header">
        <button
          className="btn icon mobile-menu-btn"
          onClick={toggle}
          aria-label="Open sidebar"
        >
          ☰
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
          <option value="deepseek-chat">chat</option>
          <option value="deepseek-reasoner">reasoner</option>
        </select>
        {convId && (
          <button
            className="btn danger"
            onClick={deleteChat}
            style={{ padding: "6px 10px" }}
          >
            Delete
          </button>
        )}
      </div>

      <div className="chat-scroll" ref={scrollRef}>
        <div className="chat-inner">
          {messages.length === 0 && (
            <p className="muted" style={{ textAlign: "center", marginTop: 40 }}>
              Say hi 👋 — ZeroArc remembers what matters across chats.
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
                  ) : (
                    <span className="muted">…</span>
                  )
                ) : (
                  m.content
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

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
