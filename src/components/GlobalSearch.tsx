"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  MessageSquare,
  NotebookPen,
  CalendarDays,
  Brain,
  Zap,
  Bell,
  Clock,
} from "lucide-react";

type Scope =
  | "all"
  | "history"
  | "memory"
  | "calendar"
  | "notes"
  | "actions"
  | "recent";

type SearchResult = {
  id: string;
  type: "history" | "memory" | "calendar" | "daily-note" | "action" | "recent";
  title: string;
  subtitle?: string;
  action: () => void;
  score?: number;
};

function safeGet(key: string): any {
  if (typeof window === "undefined") return null;
  try {
    const r = localStorage.getItem(key);
    return r ? JSON.parse(r) : null;
  } catch {
    return null;
  }
}

function trackRecent(item: {
  id: string;
  type: string;
  title: string;
  subtitle?: string;
}) {
  if (typeof window === "undefined") return;
  const key = "zeroarc.recentInteractions";
  const existing = safeGet(key) || [];
  const filtered = existing.filter(
    (r: any) => !(r.type === item.type && r.targetId === item.id),
  );
  filtered.unshift({
    id: item.id,
    targetId: item.id,
    type: item.type,
    title: item.title,
    subtitle: item.subtitle || "",
    openedAt: Date.now(),
  });
  localStorage.setItem(key, JSON.stringify(filtered.slice(0, 20)));
}

/** Check if the keyboard event target is an editable field that should capture typing. */
function isEditableTarget(e: KeyboardEvent): boolean {
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  const el = e.target as HTMLElement | null;
  if (el?.isContentEditable) return true;
  if (el?.closest?.("[contenteditable=true]")) return true;
  return false;
}

export default function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [pendingActionId, setPendingActionId] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  // Stable ref so the global listeners never need to re-register
  const openRef = useRef(open);
  openRef.current = open;
  const pendingRef = useRef(pendingActionId);
  pendingRef.current = pendingActionId;

  // ── Global toggle shortcut (registered ONCE, never re-registers) ──
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      // Alt+J or Alt+/ toggles the palette
      const isToggleKey =
        (e.altKey && e.key.toLowerCase() === "j") ||
        (e.altKey && e.key === "/");
      if (isToggleKey) {
        // Only guard when the palette is closed — once open, let the user
        // dismiss it even if the search input is focused.
        if (!openRef.current && isEditableTarget(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setOpen((v) => !v);
        return;
      }

      // Escape closes the palette — but only when it's actually open
      if (e.key === "Escape") {
        if (!openRef.current) return; // let other handlers consume Escape
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    }
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, []); // ← empty deps — registered once for the component's lifetime

  // ── Scope shortcuts (only active while the palette is open) ──
  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (!e.altKey) return;
      if (isEditableTarget(e)) return;
      const map: Record<string, Scope> = {
        "0": "all",
        "1": "history",
        "2": "memory",
        "3": "calendar",
        "4": "notes",
        "5": "actions",
        r: "recent",
      };
      if (map[e.key]) {
        e.preventDefault();
        setScope(map[e.key]);
        setSelectedIdx(0);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIdx(0);
      setScope("all");
      setPendingActionId(null);
      setClosing(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    const t = document.documentElement.getAttribute("data-theme");
    setTheme(t === "dark" ? "dark" : "light");
  }, [open]);

  // Build search index from real data
  const results = useMemo(() => {
    if (typeof window === "undefined") return {};

    const grouped: Record<string, SearchResult[]> = {};

    // Actions
    grouped.actions = [
      {
        id: "act-chat",
        type: "action" as const,
        title: "New Chat",
        subtitle: "Start conversation",
        action: () => {
          trackRecent({ id: "new-chat", type: "action", title: "New Chat" });
          router.push("/chat/new");
        },
      },
      {
        id: "act-notes",
        type: "action" as const,
        title: "Open Today's Notes",
        subtitle: "Daily notes",
        action: () => {
          trackRecent({
            id: "today-notes",
            type: "action",
            title: "Today's Notes",
          });
          router.push("/daily-notes");
        },
      },
      {
        id: "act-cal",
        type: "action" as const,
        title: "Calendar",
        subtitle: "Events & reminders",
        action: () => {
          trackRecent({ id: "calendar", type: "action", title: "Calendar" });
          router.push("/calendar");
        },
      },
      {
        id: "act-mem",
        type: "action" as const,
        title: "Memory",
        subtitle: "Remembered facts",
        action: () => {
          trackRecent({ id: "memory", type: "action", title: "Memory" });
          router.push("/memory");
        },
      },
      {
        id: "act-settings",
        type: "action" as const,
        title: "Settings",
        subtitle: "Configure ZeroArc",
        action: () => {
          trackRecent({ id: "settings", type: "action", title: "Settings" });
          router.push("/settings");
        },
      },
      {
        id: "act-theme",
        type: "action" as const,
        title: theme === "dark" ? "Switch to Light" : "Switch to Dark",
        subtitle: "Toggle theme",
        action: () => {
          const n = theme === "dark" ? "light" : "dark";
          document.documentElement.setAttribute("data-theme", n);
          localStorage.setItem("theme", n);
          setTheme(n);
        },
      },
    ];

    // Chat history from localStorage cache
    const chats = safeGet("zeroarc.cachedChats") || [];
    grouped.history = chats.map((c: any) => ({
      id: `chat-${c.id}`,
      type: "history" as const,
      title: c.title,
      subtitle: c.lastMessage || "Chat",
      action: () => {
        trackRecent({ id: String(c.id), type: "history", title: c.title });
        router.push(`/chat/${c.id}`);
      },
    }));

    // Calendar events
    const events = safeGet("zeroarc.calendarEvents") || [];
    grouped.calendar = events.map((e: any) => ({
      id: `evt-${e.id}`,
      type: "calendar" as const,
      title: e.title,
      subtitle: `${e.date}${e.time ? " · " + e.time : ""} · ${e.type}`,
      action: () => {
        trackRecent({ id: e.id, type: "calendar", title: e.title });
        router.push("/calendar");
      },
    }));

    // Daily notes
    grouped["daily-note"] = [];
    for (let i = 0; i < 30; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = `daily-note-${d.toISOString().slice(0, 10)}`;
      const text = localStorage.getItem(key);
      if (text) {
        const preview = text.slice(0, 80).replace(/\n/g, " ");
        const dateKey = d.toISOString().slice(0, 10);
        grouped["daily-note"].push({
          id: `note-${key}`,
          type: "daily-note" as const,
          title: d.toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
          }),
          subtitle: preview || "Empty",
          action: () => {
            trackRecent({
              id: dateKey,
              type: "daily-note",
              title: preview.slice(0, 40),
            });
            router.push(`/daily-notes?date=${dateKey}`);
          },
        });
      }
    }

    // Recent interactions
    const recent = safeGet("zeroarc.recentInteractions") || [];
    grouped.recent = recent.slice(0, 8).map((r: any) => ({
      id: `recent-${r.id}`,
      type: r.type as any,
      title: r.title,
      subtitle: r.subtitle,
      action: () => {
        /* replay the action based on type */
      },
      score: 0,
    }));

    // Filter
    if (!query.trim()) return grouped;

    const q = query.toLowerCase();
    const filtered: Record<string, SearchResult[]> = {};
    for (const [key, items] of Object.entries(grouped)) {
      const matched = items.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          (r.subtitle && r.subtitle.toLowerCase().includes(q)),
      );
      if (matched.length) filtered[key] = matched;
    }
    return filtered;
  }, [query, theme, router]);

  // Flatten
  const flatResults = useMemo(() => {
    const flat: { group: string; items: SearchResult[] }[] = [];
    const keys =
      scope === "all"
        ? ["actions", "recent", "history", "memory", "calendar", "daily-note"]
        : scope === "notes"
          ? ["daily-note"]
          : scope === "recent"
            ? ["recent"]
            : [scope];
    for (const key of keys) {
      const items = results[key];
      if (items && items.length) flat.push({ group: key, items });
    }
    return flat;
  }, [results, scope]);

  const allItems = useMemo(
    () => flatResults.flatMap((g) => g.items),
    [flatResults],
  );
  const selected = allItems[selectedIdx];

  // ── Safety: clamp selectedIdx when results shrink ──
  useEffect(() => {
    if (allItems.length === 0) return;
    setSelectedIdx((i) => Math.min(i, allItems.length - 1));
  }, [allItems.length]);

  // ── Auto-scroll selected item into view ──
  useEffect(() => {
    if (!resultsRef.current) return;
    const el = resultsRef.current.querySelector(
      `[data-gs-idx="${selectedIdx}"]`,
    ) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ block: "nearest", behavior: "auto" });
    }
  }, [selectedIdx]);

  function handleSelect(item: SearchResult) {
    if (pendingActionId) return;

    // Instant feedback — mark the item as pending
    setPendingActionId(item.id);

    // Execute the action (navigation, theme toggle, etc.)
    try {
      item.action();
    } catch {
      setPendingActionId(null);
      return;
    }

    // Allow the browser to paint the pending state, then begin fade-out
    setTimeout(() => setClosing(true), 80);

    // After fade-out animation completes, fully unmount
    setTimeout(() => {
      setOpen(false);
      setPendingActionId(null);
      setClosing(false);
    }, 270);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(i + 1, allItems.length - 1));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(i - 1, 0));
    }
    if (e.key === "Enter" && selected && !pendingActionId) {
      e.preventDefault();
      handleSelect(selected);
    }
  }

  function getIcon(type: string) {
    switch (type) {
      case "action":
        return <Zap size={15} />;
      case "history":
        return <MessageSquare size={15} />;
      case "daily-note":
        return <NotebookPen size={15} />;
      case "calendar":
        return <Bell size={15} />;
      case "memory":
        return <Brain size={15} />;
      case "recent":
        return <Clock size={15} />;
      default:
        return <Search size={15} />;
    }
  }

  const groupLabels: Record<string, string> = {
    actions: "Quick Actions",
    recent: "Recently Opened",
    history: "History",
    memory: "Memory",
    calendar: "Calendar",
    "daily-note": "Daily Notes",
  };
  const scopes: { key: Scope; label: string; shortcut: string }[] = [
    { key: "all", label: "All", shortcut: "0" },
    { key: "recent", label: "Recent", shortcut: "R" },
    { key: "history", label: "History", shortcut: "1" },
    { key: "calendar", label: "Calendar", shortcut: "3" },
    { key: "notes", label: "Notes", shortcut: "4" },
    { key: "actions", label: "Actions", shortcut: "5" },
  ];

  if (!open) return null;

  return (
    <div
      className={`gs-overlay${closing ? " gs-closing" : ""}`}
      onClick={() => !pendingActionId && setOpen(false)}
    >
      <div
        className={`gs-modal${closing ? " gs-closing" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        {pendingActionId && <div className="gs-loading-bar" />}
        <div className="gs-input-wrap">
          <Search size={18} className="gs-search-icon" />
          <input
            ref={inputRef}
            className="gs-input"
            placeholder="Search ZeroArc..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={handleKeyDown}
          />
          <span className="gs-shortcut">Alt+J</span>
        </div>
        <div className="gs-tabs">
          {scopes.map((s) => (
            <button
              key={s.key}
              className={`gs-tab${scope === s.key ? " active" : ""}`}
              onClick={() => {
                setScope(s.key);
                setSelectedIdx(0);
              }}
            >
              {s.label} <kbd>Alt+{s.shortcut}</kbd>
            </button>
          ))}
        </div>
        <div className="gs-results" ref={resultsRef}>
          {flatResults.length === 0 ? (
            <div className="gs-empty">No results</div>
          ) : (
            flatResults.map((group) => {
              let idx = -1;
              return (
                <div key={group.group} className="gs-group">
                  <div className="gs-group-label">
                    {groupLabels[group.group] || group.group}
                  </div>
                  {group.items.map((item) => {
                    idx = allItems.indexOf(item);
                    return (
                      <button
                        key={item.id}
                        data-gs-idx={idx}
                        className={`gs-item${idx === selectedIdx && !pendingActionId ? " selected" : ""}${pendingActionId === item.id ? " gs-pending" : ""}`}
                        onClick={() => handleSelect(item)}
                        onMouseEnter={() =>
                          !pendingActionId && setSelectedIdx(idx)
                        }
                        disabled={pendingActionId !== null}
                        aria-busy={pendingActionId === item.id || undefined}
                      >
                        <span className="gs-item-icon">
                          {getIcon(item.type)}
                        </span>
                        <span className="gs-item-text">
                          <span className="gs-item-title">{item.title}</span>
                          {item.subtitle && (
                            <span className="gs-item-sub">{item.subtitle}</span>
                          )}
                        </span>
                        {pendingActionId === item.id && (
                          <span className="gs-item-spinner" />
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
