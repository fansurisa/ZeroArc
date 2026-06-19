"use client";

import { useEffect, useMemo, useState } from "react";
import type { DragEvent, MouseEvent } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import {
  CalendarEvent,
  dateKeyOf,
  todayKey,
  getEvent,
  formatTime,
  updateEvent,
} from "@/lib/calendar";
import { useEventsInRange } from "@/lib/useEvents";
import EventPill from "./EventPill";
import EventModal from "./EventModal";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_START = 6;
const DAY_END = 22;
const PIXELS_PER_HOUR = 64;
const HOURS = Array.from(
  { length: DAY_END - DAY_START + 1 },
  (_, i) => i + DAY_START,
); // 06:00 → 22:00
const DRAG_EVENT_MIME = "application/x-zeroarc-calendar-event";

type CalendarView = "day" | "3days" | "month";
type CreateDraft = { date: string; time?: string };

/** Monday on or before `d`. */
function mondayOf(d: Date): Date {
  const out = new Date(d);
  const day = out.getDay(); // 0=Sun
  out.setDate(out.getDate() + (day === 0 ? -6 : 1 - day));
  out.setHours(0, 0, 0, 0);
  return out;
}

function addDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  out.setHours(0, 0, 0, 0);
  return out;
}

function monthStartOf(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function viewRange(anchor: Date, view: CalendarView) {
  if (view === "month") {
    const start = mondayOf(monthStartOf(anchor));
    return { start, end: addDays(start, 41) };
  }

  const start = new Date(anchor);
  start.setHours(0, 0, 0, 0);
  return { start, end: addDays(start, view === "3days" ? 2 : 0) };
}

function labelFor(anchor: Date, view: CalendarView): string {
  if (view === "month") {
    return anchor.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
  }

  if (view === "day") {
    return anchor.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }

  const end = addDays(anchor, 2);
  const sameMonth = anchor.getMonth() === end.getMonth();
  const sameYear = anchor.getFullYear() === end.getFullYear();
  if (sameMonth && sameYear) {
    return `${anchor.toLocaleDateString("en-US", { month: "long" })} ${anchor.getDate()}–${end.getDate()}, ${anchor.getFullYear()}`;
  }
  return `${anchor.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${end.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
}

function timeTop(time?: string): number {
  if (!time) return 8;
  const [h, m] = time.split(":").map(Number);
  if (Number.isNaN(h)) return 8;
  const clamped = Math.max(DAY_START, Math.min(DAY_END, h + (m || 0) / 60));
  return 12 + (clamped - DAY_START) * PIXELS_PER_HOUR;
}

function eventHeight(event: CalendarEvent): number {
  return event.type === "task" ? 42 : 48;
}

function hourTime(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

function timeFromPointer(target: HTMLElement, clientY: number): string {
  const rect = target.getBoundingClientRect();
  const maxY = (DAY_END - DAY_START + 1) * PIXELS_PER_HOUR - 1;
  const y = Math.max(0, Math.min(maxY, clientY - rect.top));
  const hour = Math.max(
    DAY_START,
    Math.min(DAY_END, DAY_START + Math.floor(y / PIXELS_PER_HOUR)),
  );
  return hourTime(hour);
}

export default function CalendarClient() {
  const [view, setView] = useState<CalendarView>("month");
  const [anchor, setAnchor] = useState(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [openEvent, setOpenEvent] = useState<CalendarEvent | null>(null);
  const [createDraft, setCreateDraft] = useState<CreateDraft | null>(null);
  const [draggingEventId, setDraggingEventId] = useState<string | null>(null);

  // Deep link: /calendar?event=<id> opens that event and focuses its date/month.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("event");
    if (!id) return;
    let alive = true;
    getEvent(id).then((ev) => {
      if (!alive || !ev) return;
      setOpenEvent(ev);
      const d = new Date(ev.date + "T00:00:00");
      setAnchor(d);
      window.history.replaceState(null, "", "/calendar");
    });
    return () => {
      alive = false;
    };
  }, []);

  const range = useMemo(() => viewRange(anchor, view), [anchor, view]);
  const startKey = dateKeyOf(range.start);
  const endKey = dateKeyOf(range.end);
  const events = useEventsInRange(startKey, endKey);

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of events) {
      const arr = map.get(e.date) ?? [];
      arr.push(e);
      map.set(e.date, arr);
    }
    return map;
  }, [events]);

  const tKey = todayKey();
  const title = labelFor(anchor, view);
  const month = anchor.getMonth();

  const monthGridStart = useMemo(
    () => mondayOf(monthStartOf(anchor)),
    [anchor],
  );
  const monthDays = useMemo(
    () => Array.from({ length: 42 }, (_, i) => addDays(monthGridStart, i)),
    [monthGridStart],
  );

  const timelineDays = useMemo(
    () =>
      Array.from({ length: view === "3days" ? 3 : 1 }, (_, i) =>
        addDays(anchor, i),
      ),
    [anchor, view],
  );

  const allDayEvents = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const day of timelineDays) {
      const key = dateKeyOf(day);
      map.set(
        key,
        (byDay.get(key) ?? []).filter((event) => !event.time),
      );
    }
    return map;
  }, [byDay, timelineDays]);

  const timedEvents = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const day of timelineDays) {
      const key = dateKeyOf(day);
      map.set(
        key,
        (byDay.get(key) ?? []).filter((event) => event.time),
      );
    }
    return map;
  }, [byDay, timelineDays]);

  function shift(delta: number) {
    setAnchor((current) => {
      if (view === "month") {
        return new Date(current.getFullYear(), current.getMonth() + delta, 1);
      }
      return addDays(current, view === "3days" ? delta * 3 : delta);
    });
  }

  function goToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    setAnchor(d);
  }

  function changeView(nextView: CalendarView) {
    setView(nextView);
    if (nextView === "month") {
      setAnchor((current) => monthStartOf(current));
    } else {
      // Day/3-day views always start from today
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      setAnchor(d);
    }
  }

  function beginDrag(event: CalendarEvent, e: DragEvent<HTMLElement>) {
    e.stopPropagation();
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(DRAG_EVENT_MIME, event.id);
    e.dataTransfer.setData("text/plain", event.id);
    setDraggingEventId(event.id);
  }

  function endDrag() {
    setDraggingEventId(null);
  }

  function hasDraggedCalendarEvent(e: DragEvent<HTMLElement>) {
    return Array.from(e.dataTransfer.types).includes(DRAG_EVENT_MIME);
  }

  function allowDrop(e: DragEvent<HTMLElement>) {
    if (!hasDraggedCalendarEvent(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }

  function droppedEventId(e: DragEvent<HTMLElement>) {
    if (!hasDraggedCalendarEvent(e)) return "";
    return e.dataTransfer.getData(DRAG_EVENT_MIME);
  }

  async function dropEvent(
    e: DragEvent<HTMLElement>,
    date: string,
    time?: string | null,
  ) {
    e.preventDefault();
    e.stopPropagation();
    const id = droppedEventId(e);
    if (!id) return;

    const patch: { date: string; time?: string | null } = { date };
    if (time !== undefined) patch.time = time;
    await updateEvent(id, patch);
    setDraggingEventId(null);
  }

  function createAtTime(key: string, e: MouseEvent<HTMLElement>) {
    setCreateDraft({
      date: key,
      time: timeFromPointer(e.currentTarget, e.clientY),
    });
  }

  return (
    <div className="container home calendar-page">
      <div className="cal-header animate-enter">
        <div className="cal-header-left">
          <Link href="/" className="btn secondary cal-back-btn">
            <ChevronLeft size={15} /> Back Home
          </Link>
          <div className="cal-title-wrap">
            <h2 className="cal-month">{title}</h2>
            <span className="cal-subtitle">
              {events.length} {events.length === 1 ? "item" : "items"} in view
            </span>
          </div>
        </div>

        <div className="cal-header-right">
          <div
            className="cal-view-switch"
            role="tablist"
            aria-label="Calendar view"
          >
            <button
              type="button"
              className={view === "day" ? "active" : ""}
              onClick={() => changeView("day")}
            >
              Day
            </button>
            <button
              type="button"
              className={view === "3days" ? "active" : ""}
              onClick={() => changeView("3days")}
            >
              3 days
            </button>
            <button
              type="button"
              className={view === "month" ? "active" : ""}
              onClick={() => changeView("month")}
            >
              Month
            </button>
          </div>

          <button className="btn secondary" onClick={goToday}>
            Today
          </button>
          <div className="cal-nav">
            <button
              className="cal-nav-btn"
              onClick={() => shift(-1)}
              aria-label="Previous"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="cal-nav-btn"
              onClick={() => shift(1)}
              aria-label="Next"
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <button
            className="btn"
            onClick={() => setCreateDraft({ date: dateKeyOf(anchor) })}
            title="New event"
          >
            <Plus size={16} /> New event
          </button>
        </div>
      </div>

      {view === "month" ? (
        <div className="cal-grid animate-enter delay-1">
          {WEEKDAYS.map((w) => (
            <div key={w} className="cal-weekday">
              {w}
            </div>
          ))}
          {monthDays.map((d) => {
            const key = dateKeyOf(d);
            const inMonth = d.getMonth() === month;
            const isToday = key === tKey;
            const dayEvents = byDay.get(key) ?? [];
            const shown = dayEvents.slice(0, 4);
            const overflow = dayEvents.length - shown.length;
            return (
              <div
                key={key}
                className={`cal-cell${inMonth ? "" : " muted-cell"}${isToday ? " today" : ""}`}
                onClick={() => setCreateDraft({ date: key })}
                onDragOver={allowDrop}
                onDrop={(e) => dropEvent(e, key)}
              >
                <div className="cal-cell-head">
                  <span className="cal-cell-num">{d.getDate()}</span>
                </div>
                <div className="cal-cell-events">
                  {shown.map((e) => (
                    <EventPill
                      key={e.id}
                      event={e}
                      compact
                      onClick={(ev) => setOpenEvent(ev)}
                      onDragStart={beginDrag}
                      onDragEnd={endDrag}
                    />
                  ))}
                  {overflow > 0 && (
                    <span className="cal-cell-more">+{overflow} more</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="cal-schedule animate-enter delay-1">
          <div className="cal-schedule-head">
            <div className="cal-time-gutter" />
            <div
              className="cal-day-heads"
              style={{
                gridTemplateColumns: `repeat(${timelineDays.length}, minmax(0, 1fr))`,
              }}
            >
              {timelineDays.map((day) => {
                const key = dateKeyOf(day);
                const isToday = key === tKey;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`cal-day-head${isToday ? " today" : ""}`}
                    onClick={() => setCreateDraft({ date: key })}
                    onDragOver={allowDrop}
                    onDrop={(e) => dropEvent(e, key)}
                  >
                    <span>
                      {day.toLocaleDateString("en-US", { weekday: "short" })}
                    </span>
                    <strong>{day.getDate()}</strong>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="cal-all-day-row">
            <div className="cal-all-day-label">All day</div>
            <div
              className="cal-all-day-cols"
              style={{
                gridTemplateColumns: `repeat(${timelineDays.length}, minmax(0, 1fr))`,
              }}
            >
              {timelineDays.map((day) => {
                const key = dateKeyOf(day);
                const list = allDayEvents.get(key) ?? [];
                return (
                  <div
                    key={key}
                    className="cal-all-day-col"
                    onClick={() => setCreateDraft({ date: key })}
                    onDragOver={allowDrop}
                    onDrop={(e) => dropEvent(e, key, null)}
                  >
                    {list.length === 0 ? (
                      <span className="cal-empty-dot" />
                    ) : (
                      list.map((event) => (
                        <EventPill
                          key={event.id}
                          event={event}
                          compact
                          onClick={(ev) => setOpenEvent(ev)}
                          onDragStart={beginDrag}
                          onDragEnd={endDrag}
                        />
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="cal-time-grid">
            <div className="cal-hours">
              {HOURS.map((hour) => (
                <div key={hour} className="cal-hour-label">
                  {hour.toString().padStart(2, "0")}:00
                </div>
              ))}
            </div>
            <div
              className="cal-time-cols"
              style={{
                gridTemplateColumns: `repeat(${timelineDays.length}, minmax(0, 1fr))`,
              }}
            >
              {timelineDays.map((day) => {
                const key = dateKeyOf(day);
                const list = timedEvents.get(key) ?? [];
                return (
                  <div
                    key={key}
                    className="cal-time-col"
                    onClick={(e) => createAtTime(key, e)}
                    onDragOver={allowDrop}
                    onDrop={(e) =>
                      dropEvent(
                        e,
                        key,
                        timeFromPointer(e.currentTarget, e.clientY),
                      )
                    }
                  >
                    {HOURS.map((hour) => (
                      <div key={hour} className="cal-hour-line" />
                    ))}
                    {list.map((event, index) => (
                      <button
                        key={event.id}
                        type="button"
                        draggable
                        className={`cal-time-event type-${event.type}${event.completed ? " done" : ""}${draggingEventId === event.id ? " dragging" : ""}`}
                        style={{
                          top: timeTop(event.time) + index * 6,
                          minHeight: eventHeight(event),
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenEvent(event);
                        }}
                        onDragStart={(e) => beginDrag(event, e)}
                        onDragEnd={endDrag}
                        title={`${event.title}${event.time ? ` · ${formatTime(event.time)}` : ""}`}
                      >
                        <span className="cal-time-event-time">
                          {event.time ? formatTime(event.time) : "All day"}
                        </span>
                        <span className="cal-time-event-title">
                          {event.title}
                        </span>
                        {event.description && (
                          <span className="cal-time-event-desc">
                            {event.description}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {openEvent && (
        <EventModal event={openEvent} onClose={() => setOpenEvent(null)} />
      )}
      {createDraft && (
        <EventModal
          createForDate={createDraft.date}
          createForTime={createDraft.time}
          onClose={() => setCreateDraft(null)}
        />
      )}
    </div>
  );
}
