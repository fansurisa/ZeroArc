"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  X,
  Trash2,
  Pencil,
  Check,
  Clock,
  CalendarDays,
  Bell,
  CheckSquare,
  MessageSquare,
  ExternalLink,
} from "lucide-react";
import {
  CalendarEvent,
  EventType,
  addEvent,
  updateEvent,
  deleteEvent,
  toggleComplete,
  relativeLabel,
  formatTime,
} from "@/lib/calendar";

type Props = {
  /** Existing event to view / edit. */
  event?: CalendarEvent | null;
  /** When set (and no `event`), open the form to create on this date. */
  createForDate?: string;
  /** Optional initial time when creating from a timeline slot. */
  createForTime?: string;
  onClose: () => void;
};

const TYPE_META: Record<EventType, { label: string; Icon: typeof Bell }> = {
  reminder: { label: "Reminder", Icon: Bell },
  event: { label: "Event", Icon: CalendarDays },
  task: { label: "Task", Icon: CheckSquare },
};

export default function EventModal({
  event,
  createForDate,
  createForTime,
  onClose,
}: Props) {
  const isNew = !event;
  const [editing, setEditing] = useState(isNew);

  const [title, setTitle] = useState(event?.title ?? "");
  const [type, setType] = useState<EventType>(event?.type ?? "reminder");
  const [date, setDate] = useState(event?.date ?? createForDate ?? "");
  const [time, setTime] = useState(event?.time ?? createForTime ?? "");
  const [description, setDescription] = useState(event?.description ?? "");

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save() {
    if (!title.trim() || !date) return;
    const basePayload = {
      title: title.trim(),
      type,
      date,
    };
    if (event) {
      await updateEvent(event.id, {
        ...basePayload,
        time: time || null,
        description: description.trim() || null,
      });
    } else {
      await addEvent({
        ...basePayload,
        time: time || undefined,
        description: description.trim() || undefined,
        source: "manual",
      });
    }
    onClose();
  }

  async function remove() {
    if (event) await deleteEvent(event.id);
    onClose();
  }

  const meta = TYPE_META[event?.type ?? type];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal event-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <span className={`event-type-chip type-${event?.type ?? type}`}>
            <meta.Icon size={13} />
            {meta.label}
          </span>
          <button className="modal-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {editing ? (
          <div className="modal-body">
            <label className="field">
              <span>Title</span>
              <input
                className="input"
                autoFocus
                value={title}
                placeholder="What should ZeroArc remember?"
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && save()}
              />
            </label>

            <div className="field-row">
              <label className="field">
                <span>Date</span>
                <input
                  className="input"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Time (optional)</span>
                <input
                  className="input"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              </label>
            </div>

            <label className="field">
              <span>Type</span>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as EventType)}
              >
                <option value="reminder">Reminder</option>
                <option value="event">Event</option>
                <option value="task">Task</option>
              </select>
            </label>

            <label className="field">
              <span>Details (optional)</span>
              <textarea
                className="textarea"
                value={description}
                placeholder="Add notes…"
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            <div className="modal-actions">
              {event && (
                <button className="btn danger" onClick={remove}>
                  <Trash2 size={15} /> Delete
                </button>
              )}
              <div className="modal-actions-right">
                <button
                  className="btn secondary"
                  onClick={() => (isNew ? onClose() : setEditing(false))}
                >
                  Cancel
                </button>
                <button
                  className="btn"
                  onClick={save}
                  disabled={!title.trim() || !date}
                >
                  {isNew ? "Add" : "Save"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          event && (
            <div className="modal-body">
              <h3
                className={`event-detail-title${event.completed ? " done" : ""}`}
              >
                {event.title}
              </h3>
              <div className="event-detail-meta">
                <span>
                  <CalendarDays size={14} />
                  {new Date(event.date + "T00:00:00").toLocaleDateString(
                    "en-US",
                    {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    },
                  )}
                  {["Today", "Tomorrow", "Yesterday"].includes(
                    relativeLabel(event.date),
                  ) && <em className="rel">· {relativeLabel(event.date)}</em>}
                </span>
                {event.time && (
                  <span>
                    <Clock size={14} />
                    {formatTime(event.time)}
                  </span>
                )}
              </div>
              {event.description && (
                <p className="event-detail-desc">{event.description}</p>
              )}

              {event.source === "chat" && event.chatId != null && (
                <div className="event-chat-link">
                  <span className="event-chat-link-label">From chat</span>
                  <Link
                    href={`/chat/${event.chatId}`}
                    className="event-chat-link-btn"
                    title="Open chat here"
                    aria-label="Open chat here"
                  >
                    <MessageSquare size={15} />
                  </Link>
                  <a
                    href={`/chat/${event.chatId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="event-chat-link-btn"
                    title="Open chat in new tab"
                    aria-label="Open chat in new tab"
                  >
                    <ExternalLink size={15} />
                  </a>
                </div>
              )}

              <div className="modal-actions">
                <button className="btn danger" onClick={remove}>
                  <Trash2 size={15} /> Delete
                </button>
                <div className="modal-actions-right">
                  <button
                    className="btn secondary"
                    onClick={async () => {
                      await toggleComplete(event.id, !event.completed);
                      onClose();
                    }}
                  >
                    <Check size={15} />
                    {event.completed ? "Mark undone" : "Mark done"}
                  </button>
                  <button className="btn" onClick={() => setEditing(true)}>
                    <Pencil size={15} /> Edit
                  </button>
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
