"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, X } from "lucide-react";
import {
  CalendarEvent,
  EVENTS_CHANGED,
  formatTime,
  getEvents,
  migrateLocalEvents,
  updateEvent,
} from "@/lib/calendar";

const CHECK_INTERVAL_MS = 30_000;
const MAX_BACKLOG_MS = 7 * 24 * 60 * 60 * 1000; // don't resurrect ancient events
const DEFAULT_HOUR = "09:00"; // when a date-only reminder fires

/** Local epoch ms an event is due. Date-only events default to 09:00 local. */
function dueAt(e: CalendarEvent): number {
  return new Date(`${e.date}T${e.time || DEFAULT_HOUR}:00`).getTime();
}

/**
 * Watches the calendar and fires a notification when an event comes due. Uses
 * the OS Notification API when permission is granted, otherwise an in-app toast.
 * The `notified` flag is persisted so each event only fires once (survives
 * reloads). Mounted once, app-wide.
 */
export default function ReminderNotifier() {
  const [toast, setToast] = useState<CalendarEvent | null>(null);
  const firing = useRef(false);

  const check = useCallback(async () => {
    if (firing.current) return;
    firing.current = true;
    try {
      const now = Date.now();
      const events = await getEvents();
      const due = events.filter((e) => {
        if (e.completed || e.notified) return false;
        const t = dueAt(e);
        return t <= now && t >= now - MAX_BACKLOG_MS;
      });
      for (const e of due) {
        const body = e.time ? formatTime(e.time) : "Today";
        const granted =
          typeof Notification !== "undefined" &&
          Notification.permission === "granted";
        if (granted) {
          try {
            new Notification(e.title, {
              body: e.description ? `${body} · ${e.description}` : body,
              tag: e.id,
            });
          } catch {
            setToast(e);
          }
        } else {
          setToast(e);
        }
        // Persist so it never fires again (also bumps the in-memory store).
        await updateEvent(e.id, { notified: true });
      }
    } finally {
      firing.current = false;
    }
  }, []);

  useEffect(() => {
    // Ask once; if denied we silently fall back to the in-app toast.
    if (
      typeof Notification !== "undefined" &&
      Notification.permission === "default"
    ) {
      Notification.requestPermission().catch(() => {});
    }
    // Bring any pre-SQLite localStorage events across, then run the first check.
    migrateLocalEvents().then(check);
    const id = setInterval(check, CHECK_INTERVAL_MS);
    window.addEventListener(EVENTS_CHANGED, check);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(id);
      window.removeEventListener(EVENTS_CHANGED, check);
      window.removeEventListener("focus", check);
    };
  }, [check]);

  // Auto-dismiss the in-app fallback after a while.
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 12_000);
    return () => clearTimeout(id);
  }, [toast]);

  if (!toast) return null;

  return (
    <div className="event-toast reminder-toast" role="alert">
      <span className="event-toast-icon">
        <Bell size={16} />
      </span>
      <div className="event-toast-body">
        <strong>{toast.title}</strong>
        <span className="event-toast-sub">
          {toast.time ? formatTime(toast.time) : "Today"}
          {toast.description ? ` · ${toast.description}` : ""}
        </span>
      </div>
      <Link
        href={`/calendar?event=${toast.id}`}
        className="event-toast-view"
        onClick={() => setToast(null)}
      >
        Open
      </Link>
      <button
        className="reminder-toast-close"
        onClick={() => setToast(null)}
        aria-label="Dismiss"
      >
        <X size={15} />
      </button>
    </div>
  );
}
