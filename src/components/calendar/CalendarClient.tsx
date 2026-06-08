"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { CalendarEvent, dateKeyOf, todayKey, getEvent } from "@/lib/calendar";
import { useEventsInRange } from "@/lib/useEvents";
import EventPill from "./EventPill";
import EventModal from "./EventModal";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Monday on or before `d`. */
function mondayOf(d: Date): Date {
  const out = new Date(d);
  const day = out.getDay(); // 0=Sun
  out.setDate(out.getDate() + (day === 0 ? -6 : 1 - day));
  out.setHours(0, 0, 0, 0);
  return out;
}

export default function CalendarClient() {
  // Anchor = first day of the visible month
  const [anchor, setAnchor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [openEvent, setOpenEvent] = useState<CalendarEvent | null>(null);
  const [createDate, setCreateDate] = useState<string | null>(null);

  // Deep link: /calendar?event=<id> opens that event and focuses its month.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("event");
    if (!id) return;
    let alive = true;
    getEvent(id).then((ev) => {
      if (!alive || !ev) return;
      setOpenEvent(ev);
      const d = new Date(ev.date + "T00:00:00");
      setAnchor(new Date(d.getFullYear(), d.getMonth(), 1));
      // Strip the query so a refresh / back doesn't re-open it.
      window.history.replaceState(null, "", "/calendar");
    });
    return () => {
      alive = false;
    };
  }, []);

  // 6-week grid starting from the Monday of the week containing the 1st
  const gridStart = useMemo(() => mondayOf(anchor), [anchor]);
  const days = useMemo(
    () =>
      Array.from({ length: 42 }, (_, i) => {
        const d = new Date(gridStart);
        d.setDate(d.getDate() + i);
        return d;
      }),
    [gridStart],
  );

  const startKey = dateKeyOf(days[0]);
  const endKey = dateKeyOf(days[41]);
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
  const month = anchor.getMonth();
  const monthLabel = anchor.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  function shiftMonth(delta: number) {
    setAnchor((a) => new Date(a.getFullYear(), a.getMonth() + delta, 1));
  }
  function goToday() {
    const d = new Date();
    setAnchor(new Date(d.getFullYear(), d.getMonth(), 1));
  }

  return (
    <div className="container home calendar-page">
      <div className="cal-header animate-enter">
        <div className="cal-header-left">
          <Link
            href="/"
            className="btn secondary"
            style={{ padding: "7px 12px", fontSize: 13 }}
          >
            <ChevronLeft size={15} /> Back Home
          </Link>
          <h2 className="cal-month">{monthLabel}</h2>
        </div>
        <div className="cal-header-right">
          <button className="btn secondary" onClick={goToday}>
            Today
          </button>
          <div className="cal-nav">
            <button
              className="cal-nav-btn"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="cal-nav-btn"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <button
            className="btn"
            onClick={() => setCreateDate(tKey)}
            title="New event"
          >
            <Plus size={16} /> New event
          </button>
        </div>
      </div>

      <div className="cal-grid animate-enter delay-1">
        {WEEKDAYS.map((w) => (
          <div key={w} className="cal-weekday">
            {w}
          </div>
        ))}
        {days.map((d) => {
          const key = dateKeyOf(d);
          const inMonth = d.getMonth() === month;
          const isToday = key === tKey;
          const dayEvents = byDay.get(key) ?? [];
          const shown = dayEvents.slice(0, 3);
          const overflow = dayEvents.length - shown.length;
          return (
            <div
              key={key}
              className={`cal-cell${inMonth ? "" : " muted-cell"}${isToday ? " today" : ""}`}
              onClick={() => setCreateDate(key)}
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

      {openEvent && (
        <EventModal event={openEvent} onClose={() => setOpenEvent(null)} />
      )}
      {createDate && (
        <EventModal createForDate={createDate} onClose={() => setCreateDate(null)} />
      )}
    </div>
  );
}
