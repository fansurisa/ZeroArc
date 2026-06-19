"use client";

import type { DragEvent } from "react";
import { Bell, CalendarDays, CheckSquare } from "lucide-react";
import { CalendarEvent, formatTime } from "@/lib/calendar";

const ICON = {
  reminder: Bell,
  event: CalendarDays,
  task: CheckSquare,
} as const;

type Props = {
  event: CalendarEvent;
  onClick: (event: CalendarEvent) => void;
  onDragStart?: (event: CalendarEvent, e: DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
  /** Hide the leading icon (tight spaces like calendar cells). */
  compact?: boolean;
};

export default function EventPill({
  event,
  onClick,
  onDragStart,
  onDragEnd,
  compact,
}: Props) {
  const Icon = ICON[event.type];
  return (
    <button
      type="button"
      className={`event-pill type-${event.type}${event.completed ? " done" : ""}`}
      draggable={Boolean(onDragStart)}
      onClick={(e) => {
        e.stopPropagation();
        onClick(event);
      }}
      onDragStart={(e) => onDragStart?.(event, e)}
      onDragEnd={onDragEnd}
      title={`${event.title}${event.time ? ` · ${formatTime(event.time)}` : ""}`}
    >
      {!compact && <Icon size={12} className="event-pill-icon" />}
      {event.time && (
        <span className="event-pill-time">{formatTime(event.time)}</span>
      )}
      <span className="event-pill-title">{event.title}</span>
    </button>
  );
}
