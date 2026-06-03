"use client";

import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import {
  Sparkles,
  MessageSquarePlus,
  NotebookPen,
  CalendarDays,
  Brain,
  Settings,
  PanelLeftClose,
  Menu,
} from "lucide-react";
import ThemeToggle from "./ThemeToggle";
import { useSidebar } from "./SidebarContext";

type Conv = { id: number; title: string; updated_at: number };

export default function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { collapsed, toggle, setCollapsed } = useSidebar();
  const [chats, setChats] = useState<Conv[]>([]);
  const [ctxMenu, setCtxMenu] = useState<{
    id: number;
    x: number;
    y: number;
  } | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const renameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/conversations")
      .then((r) => r.json())
      .then(setChats)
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

  function newChat() {
    router.push("/chat/new");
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
      {!collapsed && (
        <div className="sidebar-overlay" onClick={() => setCollapsed(true)} />
      )}
      <aside className={`sidebar${collapsed ? " collapsed" : ""}`}>
        {/* Toggle + brand */}
        <div className="sidebar-top">
          {!collapsed && (
            <Link href="/" className="brand" onClick={() => setCollapsed(true)}>
              <span className="brand-mark">
                <Sparkles size={20} strokeWidth={2} />
              </span>
              <span className="brand-text">ZeroArc</span>
            </Link>
          )}
          <button
            className="sidebar-toggle"
            onClick={toggle}
            title={collapsed ? "Expand" : "Collapse"}
          >
            {collapsed ? <Menu size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>

        {/* New Chat */}
        <button
          className={`sidebar-new-btn${collapsed ? " icon-only" : ""}`}
          onClick={newChat}
          title="New Chat"
        >
          <MessageSquarePlus size={collapsed ? 20 : 18} />
          {!collapsed && <span>New Chat</span>}
        </button>

        {/* Chat history — only when expanded */}
        {!collapsed && (
          <nav className="sidebar-chats">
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
                    onClick={() => setCollapsed(true)}
                    title={c.title}
                  >
                    <span className="sidebar-chat-title">{c.title}</span>
                  </Link>
                )}
              </div>
            ))}
          </nav>
        )}

        {/* Spacer pushes bottom nav down when collapsed (no chat history) */}
        {collapsed && <div className="sidebar-spacer" />}

        {/* Bottom nav */}
        <nav className="sidebar-nav">
          <Link
            href="/daily-notes"
            className={navCls("/daily-notes")}
            onClick={() => setCollapsed(true)}
            title="Daily Notes"
          >
            <NotebookPen size={collapsed ? 20 : 18} />
            {!collapsed && <span className="sni-label">Daily Notes</span>}
          </Link>
          <Link
            href="/calendar"
            className={navCls("/calendar")}
            onClick={() => setCollapsed(true)}
            title="Calendar"
          >
            <CalendarDays size={collapsed ? 20 : 18} />
            {!collapsed && <span className="sni-label">Calendar</span>}
          </Link>
          <Link
            href="/memory"
            className={navCls("/memory")}
            onClick={() => setCollapsed(true)}
            title="Memory"
          >
            <Brain size={collapsed ? 20 : 18} />
            {!collapsed && <span className="sni-label">Memory</span>}
          </Link>
          <Link
            href="/settings"
            className={navCls("/settings")}
            onClick={() => setCollapsed(true)}
            title="Settings"
          >
            <Settings size={collapsed ? 20 : 18} />
            {!collapsed && <span className="sni-label">Settings</span>}
          </Link>
          <ThemeToggle />
        </nav>
      </aside>

      {/* Context menu */}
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
