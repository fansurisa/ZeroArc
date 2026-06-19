"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Send, RotateCcw, Copy, Check, ArrowUp, ArrowDown } from "lucide-react";
import { useSidebar } from "./SidebarContext";

type Msg = {
  id: number;
  role: string;
  content: string;
  meta?: Record<string, unknown>;
};

type Status = {
  state: "disabled" | "missing_token" | "running" | "error";
  detail: string;
};

export default function TelegramClient({
  initialMessages,
  initialStatus,
}: {
  initialMessages: Msg[];
  initialStatus: Status | null;
}) {
  const { toggle } = useSidebar();
  const [messages, setMessages] = useState<Msg[]>(initialMessages);
  const [status, setStatus] = useState<Status | null>(initialStatus);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  // ── Scroll controls ─────────────────────────────────────────────────
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isNearTop, setIsNearTop] = useState(true);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const scrollTickRef = useRef(false);

  const checkScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const threshold = 100;
    setIsNearTop(el.scrollTop < threshold);
    setIsNearBottom(
      el.scrollHeight - el.scrollTop - el.clientHeight < threshold,
    );
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    function onScroll() {
      if (scrollTickRef.current) return;
      scrollTickRef.current = true;
      requestAnimationFrame(() => {
        scrollTickRef.current = false;
        checkScroll();
      });
    }
    checkScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [checkScroll]);

  // Re-check when messages change (e.g. after reset or new data)
  useEffect(() => {
    checkScroll();
  }, [messages, checkScroll]);

  function getScrollBehavior(): ScrollBehavior {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return "instant";
    }
    return "smooth";
  }

  function scrollToTop() {
    scrollRef.current?.scrollTo({ top: 0, behavior: getScrollBehavior() });
  }

  function scrollToBottom() {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: getScrollBehavior() });
  }

  // Refresh status on mount
  useEffect(() => {
    fetch("/api/telegram/status")
      .then((r) => r.json())
      .then((s) => setStatus({ state: s.state, detail: s.detail }))
      .catch(() => {});
  }, []);

  async function copyMsg(content: string, idx: number) {
    await navigator.clipboard.writeText(content);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  }

  async function handleReset() {
    setShowResetModal(false);
    setResetting(true);
    try {
      const r = await fetch("/api/telegram/reset", { method: "POST" }).then(
        (x) => x.json(),
      );
      if (r.ok) {
        setMessages(r.messages || []);
        if (r.status) {
          setStatus({ state: r.status.state, detail: r.status.detail });
        }
      }
    } catch {}
    setResetting(false);
  }

  const statusLabel: Record<string, string> = {
    running: "Running",
    error: "Stopped",
    disabled: "Disabled",
    missing_token: "No Token",
  };

  return (
    <div className="chat-wrap">
      {/* Header */}
      <div className="chat-header">
        <button
          className="btn icon mobile-menu-btn"
          onClick={toggle}
          aria-label="Open sidebar"
        >
          <span style={{ fontSize: 18 }}>☰</span>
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
          <Send size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
          Telegram
        </strong>
        {status && (
          <span
            className="telegram-status-badge"
            data-state={status.state}
            style={{
              marginRight: 10,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12,
              padding: "3px 10px",
              borderRadius: "var(--radius-sm)",
              background:
                status.state === "running"
                  ? "var(--accent-bg, rgba(99,102,241,0.12))"
                  : status.state === "error"
                    ? "var(--danger-bg, rgba(239,68,68,0.12))"
                    : "var(--panel-2)",
              color:
                status.state === "running"
                  ? "var(--accent)"
                  : status.state === "error"
                    ? "var(--danger)"
                    : "var(--muted)",
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background:
                  status.state === "running"
                    ? "var(--accent)"
                    : status.state === "error"
                      ? "var(--danger)"
                      : "var(--muted)",
                display: "inline-block",
              }}
            />
            {statusLabel[status.state] || status.state}
          </span>
        )}
        <button
          className="btn secondary telegram-reset-btn"
          onClick={() => setShowResetModal(true)}
          disabled={resetting}
          title="Reset Telegram chat"
        >
          <RotateCcw size={14} />
          <span className="telegram-reset-label">Reset</span>
        </button>
      </div>

      {/* Messages */}
      <div className="chat-scroll" ref={scrollRef}>
        <div className="chat-inner">
          {messages.length === 0 && (
            <div className="telegram-empty">
              <Send size={32} style={{ opacity: 0.3, marginBottom: 12 }} />
              {status?.state === "disabled" ? (
                <>
                  <p className="muted" style={{ marginBottom: 6 }}>
                    Telegram bot is disabled.
                  </p>
                  <p className="muted" style={{ fontSize: 13 }}>
                    Enable it in{" "}
                    <a href="/settings" style={{ color: "var(--accent)" }}>
                      Settings
                    </a>{" "}
                    to start chatting from your phone.
                  </p>
                </>
              ) : status?.state === "missing_token" ? (
                <>
                  <p className="muted" style={{ marginBottom: 6 }}>
                    Bot token not configured.
                  </p>
                  <p className="muted" style={{ fontSize: 13 }}>
                    Add your bot token in{" "}
                    <a href="/settings" style={{ color: "var(--accent)" }}>
                      Settings
                    </a>
                    .
                  </p>
                </>
              ) : (
                <>
                  <p className="muted" style={{ marginBottom: 6 }}>
                    No Telegram messages yet.
                  </p>
                  <p className="muted" style={{ fontSize: 13 }}>
                    Send <code>/start</code> to your bot from Telegram.
                  </p>
                </>
              )}
            </div>
          )}
          {messages.map((m, i) => (
            <div
              key={m.id || i}
              className={`msg ${m.role}`}
              data-message-id={m.id}
              data-role={m.role}
            >
              <div className="bubble">
                {m.role === "assistant" ? (
                  m.content ? (
                    <div className="chat-markdown">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {m.content}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    <span className="muted">…</span>
                  )
                ) : (
                  m.content
                )}
                {m.meta && m.role === "assistant" && m.content && (
                  <div className="msg-meta">
                    {[
                      m.meta.model,
                      m.meta.thinking ? "Thinking: On" : null,
                      m.meta.tokens != null
                        ? `${m.meta.estimated ? "~" : ""}${(m.meta.tokens as number).toLocaleString()} tokens`
                        : null,
                      m.meta.durationMs != null
                        ? `${((m.meta.durationMs as number) / 1000).toFixed(1)}s`
                        : null,
                      m.meta.timestamp
                        ? new Date(
                            m.meta.timestamp as string,
                          ).toLocaleTimeString("en-US", {
                            hour: "numeric",
                            minute: "2-digit",
                            hour12: true,
                          })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                )}
              </div>
              {/* Read-only actions: copy only */}
              {m.content && (
                <div className="msg-actions">
                  <button
                    className="msg-action-btn"
                    onClick={() => copyMsg(m.content, i)}
                    title="Copy"
                  >
                    {copiedIdx === i ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedIdx === i ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Floating scroll controls */}
      {messages.length > 0 && (!isNearTop || !isNearBottom) && (
        <div className="telegram-scroll-controls">
          {!isNearTop && (
            <button
              className="telegram-scroll-fab"
              onClick={scrollToTop}
              aria-label="Scroll to top"
            >
              <ArrowUp size={16} />
            </button>
          )}
          {!isNearBottom && (
            <button
              className="telegram-scroll-fab"
              onClick={scrollToBottom}
              aria-label="Scroll to bottom"
            >
              <ArrowDown size={16} />
            </button>
          )}
        </div>
      )}

      {/* Footer helper */}
      <div className="telegram-footer">
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          Web view is read-only. Use Telegram to chat.
        </p>
      </div>

      {/* Reset confirm modal */}
      {showResetModal && (
        <div className="modal-overlay" onClick={() => setShowResetModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Reset Telegram chat?</h3>
            </div>
            <div className="modal-body">
              <p>
                This clears the visible Telegram conversation in ZeroArc and
                starts a new Telegram session. Your Telegram bot settings will
                stay unchanged.
              </p>
            </div>
            <div className="modal-actions">
              <button
                className="btn secondary"
                onClick={() => setShowResetModal(false)}
              >
                Cancel
              </button>
              <button className="btn danger" onClick={handleReset}>
                Reset Telegram chat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
