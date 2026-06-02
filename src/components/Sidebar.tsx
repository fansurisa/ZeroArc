"use client";

import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import ThemeToggle from "./ThemeToggle";
import { useSidebar } from "./SidebarContext";

type Conv = { id: number; title: string; updated_at: number };

export default function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { collapsed, toggle, setCollapsed } = useSidebar();
  const [chats, setChats] = useState<Conv[]>([]);

  // Load chat history
  useEffect(() => {
    fetch("/api/conversations")
      .then((r) => r.json())
      .then(setChats)
      .catch(() => {});
  }, [pathname]);

  function newChat() {
    router.push("/chat/new");
  }

  function isActive(id: number) {
    return pathname === `/chat/${id}`;
  }

  return (
    <>
      {/* Overlay for mobile when sidebar is open */}
      {!collapsed && (
        <div className="sidebar-overlay" onClick={() => setCollapsed(true)} />
      )}

      <aside className={`sidebar${collapsed ? " collapsed" : ""}`}>
        <div className="sidebar-top">
          <Link href="/" className="brand" onClick={() => setCollapsed(true)}>
            ZeroArc
          </Link>
          <button
            className="btn icon sidebar-toggle"
            onClick={toggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? "☰" : "◀"}
          </button>
        </div>

        <button className="btn sidebar-new" onClick={newChat}>
          + New Chat
        </button>

        <nav className="sidebar-chats">
          {chats.length === 0 && (
            <p className="muted" style={{ fontSize: 13, padding: "0 4px" }}>
              No chats yet
            </p>
          )}
          {chats.map((c) => (
            <Link
              key={c.id}
              href={`/chat/${c.id}`}
              className={`sidebar-chat-item${isActive(c.id) ? " active" : ""}`}
              onClick={() => setCollapsed(true)}
            >
              <span className="sidebar-chat-title">{c.title}</span>
            </Link>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <Link
            href="/memory"
            className={`sidebar-link${pathname === "/memory" ? " active" : ""}`}
          >
            🧠 Memory
          </Link>
          <Link
            href="/settings"
            className={`sidebar-link${pathname === "/settings" ? " active" : ""}`}
          >
            ⚙ Settings
          </Link>
          <ThemeToggle />
        </div>
      </aside>
    </>
  );
}
