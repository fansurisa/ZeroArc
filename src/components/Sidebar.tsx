"use client";

import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import {
  MessageSquarePlus,
  NotebookPen,
  CalendarDays,
  Brain,
  Settings,
  PanelLeftClose,
  Menu,
  Type,
  Pin,
  PinOff,
  Send,
} from "lucide-react";
import { useDisplaySettings } from "./DisplaySettingsContext";
import { Skeleton } from "./Skeleton";
import ThemeToggle from "./ThemeToggle";
import { useSidebar } from "./SidebarContext";

type Conv = { id: number; title: string; updated_at: number };

export default function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { collapsed, toggle, setCollapsed, pinned, setPinned, togglePin } =
    useSidebar();
  const [chats, setChats] = useState<Conv[]>([]);
  const [loading, setLoading] = useState(true);
  const [ctxMenu, setCtxMenu] = useState<{
    id: number;
    x: number;
    y: number;
  } | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const renameRef = useRef<HTMLInputElement>(null);
  const [aaOpen, setAaOpen] = useState(false);
  const [aaPos, setAaPos] = useState<{ x: number; y: number } | null>(null);
  const aaPanelRef = useRef<HTMLDivElement>(null);
  const { s, set, reset } = useDisplaySettings();

  useEffect(() => {
    fetch("/api/conversations")
      .then((r) => r.json())
      .then((r) => {
        setChats(r);
        setLoading(false);
        try {
          localStorage.setItem("zeroarc.cachedChats", JSON.stringify(r));
        } catch {}
      })
      .catch(() => {});
  }, [pathname]);

  // Toggle grid class on app-shell for smooth transition
  useEffect(() => {
    const shell = document.querySelector(".app-shell");
    if (!shell) return;
    if (collapsed) shell.classList.add("sidebar-collapsed");
    else shell.classList.remove("sidebar-collapsed");
  }, [collapsed]);

  useEffect(() => {
    if (renaming !== null && renameRef.current) renameRef.current.focus();
  }, [renaming]);

  useEffect(() => {
    if (!ctxMenu) return;
    function close() {
      setCtxMenu(null);
    }
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, [ctxMenu]);

  useEffect(() => {
    if (!aaOpen) return;
    function close(e: MouseEvent) {
      if (
        aaPanelRef.current &&
        !aaPanelRef.current.contains(e.target as Node)
      ) {
        setAaOpen(false);
      }
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [aaOpen]);

  function toggleAa(e: React.MouseEvent) {
    if (aaOpen) {
      setAaOpen(false);
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const panelH = 440; // approximate panel height
    const y = Math.min(rect.top, window.innerHeight - panelH - 12);
    setAaPos({ x: rect.right + 8, y: Math.max(8, y) });
    setAaOpen(true);
  }

  // When pinned, clicking nav links should NOT auto-collapse.
  // When unpinned, keep the existing behavior.
  function handleNavClick() {
    if (!pinned) setCollapsed(true);
  }

  function newChat() {
    if (!pinned) setCollapsed(true);
    router.push("/chat/new");
  }

  // Toggle sidebar: if pinned and user clicks close, unpin first then collapse.
  function handleToggle() {
    if (pinned && !collapsed) {
      // Closing pinned sidebar: unpin + collapse
      setPinned(false);
      setCollapsed(true);
    } else if (pinned && collapsed) {
      // Expanding pinned sidebar (should not happen normally, but handle)
      setCollapsed(false);
    } else {
      toggle();
    }
  }

  // Pin button: if collapsed, expand first then pin.
  function handlePin() {
    if (collapsed) {
      setCollapsed(false);
    }
    togglePin();
  }
  function isActive(id: number) {
    return pathname === `/chat/${id}`;
  }
  function navActive(path: string) {
    return pathname === path;
  }
  function navCls(path: string) {
    return `sidebar-nav-item${collapsed ? " icon-only" : ""}${navActive(path) ? " active" : ""}`;
  }

  function handleContext(e: React.MouseEvent, id: number) {
    e.preventDefault();
    setCtxMenu({ id, x: e.clientX, y: e.clientY });
  }

  async function handleRename(id: number) {
    setCtxMenu(null);
    const chat = chats.find((c) => c.id === id);
    if (!chat) return;
    setRenaming(id);
    setRenameVal(chat.title);
  }

  async function submitRename(id: number) {
    const val = renameVal.trim();
    if (val) {
      await fetch(`/api/conversations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: val }),
      });
      setChats((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: val } : c)),
      );
    }
    setRenaming(null);
    setRenameVal("");
  }

  async function handleDelete(id: number) {
    setCtxMenu(null);
    await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    setChats((prev) => prev.filter((c) => c.id !== id));
    if (isActive(id)) router.push("/");
  }

  function handleRenameKey(e: React.KeyboardEvent, id: number) {
    if (e.key === "Enter") submitRename(id);
    if (e.key === "Escape") {
      setRenaming(null);
      setRenameVal("");
    }
  }

  return (
    <>
      {!collapsed && <div className="sidebar-overlay" onClick={handleToggle} />}
      <aside
        className={`sidebar${collapsed ? " collapsed" : ""}${pinned ? " pinned" : ""}`}
      >
        <div className="sidebar-top">
          {!collapsed && (
            <Link href="/" className="brand" onClick={handleNavClick}>
              <span className="brand-text">ZeroArc</span>
            </Link>
          )}
          <div className="sidebar-top-actions">
            {(!collapsed || (collapsed && pinned)) && (
              <button
                className="sidebar-pin-btn"
                onClick={handlePin}
                title={pinned ? "Unpin sidebar" : "Pin sidebar"}
                aria-label={pinned ? "Unpin sidebar" : "Pin sidebar"}
              >
                {pinned ? <PinOff size={16} /> : <Pin size={16} />}
              </button>
            )}
            <button
              className="sidebar-toggle"
              onClick={handleToggle}
              title={collapsed ? "Expand" : "Collapse"}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? <Menu size={18} /> : <PanelLeftClose size={18} />}
            </button>
          </div>
        </div>

        <div className="sidebar-new-wrap">
          <button
            className={`sidebar-new-btn${collapsed ? " icon-only" : ""}`}
            onClick={newChat}
            title="New Chat"
          >
            <MessageSquarePlus size={collapsed ? 20 : 18} />
            {!collapsed && <span className="sb-label">New Chat</span>}
          </button>
        </div>

        {!collapsed && (
          <nav className="sidebar-chats" aria-label="Recent chats">
            {chats.length === 0 && (
              <p className="muted" style={{ fontSize: 13, padding: "0 4px" }}>
                No chats yet
              </p>
            )}
            {chats.map((c) => (
              <div
                key={c.id}
                className="sidebar-chat-wrap"
                onContextMenu={(e) => handleContext(e, c.id)}
              >
                {renaming === c.id ? (
                  <input
                    ref={renameRef}
                    className="sidebar-rename-input"
                    value={renameVal}
                    onChange={(e) => setRenameVal(e.target.value)}
                    onBlur={() => submitRename(c.id)}
                    onKeyDown={(e) => handleRenameKey(e, c.id)}
                  />
                ) : (
                  <Link
                    href={`/chat/${c.id}`}
                    className={`sidebar-chat-item${isActive(c.id) ? " active" : ""}`}
                    onClick={handleNavClick}
                    title={c.title}
                  >
                    <span className="sidebar-chat-title">{c.title}</span>
                  </Link>
                )}
              </div>
            ))}
          </nav>
        )}

        {collapsed && <div className="sidebar-spacer" />}

        <nav className="sidebar-nav" aria-label="Sidebar navigation">
          {!collapsed && <div className="sidebar-nav-label">Workspace</div>}
          <div className="sidebar-nav-main">
            <Link
              href="/daily-notes"
              className={navCls("/daily-notes")}
              onClick={handleNavClick}
              title="Daily Notes"
            >
              <NotebookPen size={collapsed ? 20 : 18} />
              {!collapsed && <span className="sni-label">Notes</span>}
            </Link>
            <Link
              href="/calendar"
              className={navCls("/calendar")}
              onClick={handleNavClick}
              title="Calendar"
            >
              <CalendarDays size={collapsed ? 20 : 18} />
              {!collapsed && <span className="sni-label">Calendar</span>}
            </Link>
            <Link
              href="/memory"
              className={navCls("/memory")}
              onClick={handleNavClick}
              title="Memory"
            >
              <Brain size={collapsed ? 20 : 18} />
              {!collapsed && <span className="sni-label">Memory</span>}
            </Link>
            <Link
              href="/telegram"
              className={navCls("/telegram")}
              onClick={handleNavClick}
              title="Telegram"
            >
              <Send size={collapsed ? 20 : 18} />
              {!collapsed && <span className="sni-label">Telegram</span>}
            </Link>
          </div>

          <div className="sidebar-utility-row" aria-label="Quick controls">
            <Link
              href="/settings"
              className={`${navCls("/settings")} sidebar-utility-btn`}
              onClick={handleNavClick}
              title="Settings"
              aria-label="Settings"
            >
              <Settings size={collapsed ? 20 : 18} />
              <span className="sni-label">Settings</span>
            </Link>
            <button
              className={`sidebar-nav-item sidebar-utility-btn${collapsed ? " icon-only" : ""}${aaOpen ? " active" : ""}`}
              onClick={toggleAa}
              title="Display settings"
              aria-label="Display settings"
            >
              <Type size={collapsed ? 20 : 18} />
              <span className="sni-label">Display</span>
            </button>
            <ThemeToggle />
          </div>
        </nav>
      </aside>

      {aaOpen && aaPos && (
        <div
          ref={aaPanelRef}
          className="display-panel"
          style={{ left: aaPos.x, top: aaPos.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="dp-title">Display</div>

          {/* Density */}
          <div className="dp-section">
            <div className="dp-label">
              <span>Density</span>
            </div>
            <div className="dp-pills">
              {(["Comfortable", "Normal", "Dense"] as const).map((label, i) => (
                <button
                  key={label}
                  className={`dp-pill${s.density === i ? " active" : ""}`}
                  onClick={() => set("density", i)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Width */}
          <div className="dp-section">
            <div className="dp-label">
              <span>Chat width</span>
            </div>
            <div className="dp-pills">
              {(["Wide", "Normal", "Narrow"] as const).map((label) => {
                const val = label.toLowerCase() as "wide" | "normal" | "narrow";
                return (
                  <button
                    key={label}
                    className={`dp-pill${s.width === val ? " active" : ""}`}
                    onClick={() => set("width", val)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <button className="dp-reset" onClick={reset}>
            Reset to defaults
          </button>
        </div>
      )}

      {ctxMenu && (
        <div className="ctx-overlay" onClick={() => setCtxMenu(null)}>
          <div
            className="ctx-menu"
            style={{ left: ctxMenu.x, top: ctxMenu.y }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="ctx-item"
              onClick={() => handleRename(ctxMenu.id)}
            >
              Rename
            </button>
            <button
              className="ctx-item danger"
              onClick={() => handleDelete(ctxMenu.id)}
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </>
  );
}
