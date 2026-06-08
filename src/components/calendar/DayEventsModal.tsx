"use client";

import { useEffect, useState } from "react";
import { X, Plus, Bell, CalendarDays, CheckSquare } from "lucide-react";
import { CalendarEvent, formatTime } from "@/lib/calendar";
import { useEventsForDate } from "@/lib/useEvents";
import EventModal from "./EventModal";

const ICON = {
  reminder: Bell,
  event: CalendarDays,
  task: CheckSquare,
} as const;

type Props = {
  dateKey: string;
  onClose: () => void;
};

/** Lists every event for a single day; rows open the detail modal. */
export default function DayEventsModal({ dateKey, onClose }: Props) {
  const events = useEventsForDate(dateKey);
  const [selected, setSelected] = useState<CalendarEvent | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const label = new Date(dateKey + "T00:00:00").toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <>
      <div className="modal-overlay" onClick={onClose}>
        <div
          className="modal"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-header">
            <span className="event-type-chip">
              <CalendarDays size={13} />
              {label}
            </span>
            <button className="modal-close" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>

          <div className="modal-body">
            <div className="day-events-list">
              {events.map((e) => {
                const Icon = ICON[e.type];
                return (
                  <button
                    key={e.id}
                    className={`day-event-row${e.completed ? " done" : ""}`}
                    onClick={() => setSelected(e)}
                  >
                    <span className="row-icon">
                      <Icon size={15} />
                    </span>
                    <span className="row-main">
                      <span className="row-title">{e.title}</span>
                      {e.time && (
                        <span className="row-time">{formatTime(e.time)}</span>
                      )}
                    </span>
                  </button>
                );
              })}
              {events.length === 0 && (
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  No events for this day.
                </p>
              )}
            </div>

            <button className="btn secondary" onClick={() => setCreating(true)}>
              <Plus size={15} /> Add event
            </button>
          </div>
        </div>
      </div>

      {selected && (
        <EventModal event={selected} onClose={() => setSelected(null)} />
      )}
      {creating && (
        <EventModal createForDate={dateKey} onClose={() => setCreating(false)} />
      )}
    </>
  );
}
