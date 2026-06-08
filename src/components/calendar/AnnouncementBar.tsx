"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, ChevronRight } from "lucide-react";
import { CalendarEvent, relativeLabel, formatTime } from "@/lib/calendar";
import { useUpcomingEvents } from "@/lib/useEvents";
import EventModal from "./EventModal";

export default function AnnouncementBar() {
  const upcoming = useUpcomingEvents(3);
  const [open, setOpen] = useState<CalendarEvent | null>(null);

  if (upcoming.length === 0) return null;
  const next = upcoming[0];
  const more = upcoming.length - 1;

  return (
    <>
      <div className="announce-bar animate-enter">
        <button className="announce-main" onClick={() => setOpen(next)}>
          <span className="announce-icon">
            <Bell size={15} />
          </span>
          <span className="announce-text">
            <span className="announce-when">{relativeLabel(next.date)}</span>
            <span className="announce-title">{next.title}</span>
            {next.time && (
              <span className="announce-time">{formatTime(next.time)}</span>
            )}
          </span>
        </button>
        <div className="announce-right">
          {more > 0 && <span className="announce-more">+{more} more</span>}
          <Link href="/calendar" className="announce-link" title="Open calendar">
            Calendar
            <ChevronRight size={15} />
          </Link>
        </div>
      </div>

      {open && <EventModal event={open} onClose={() => setOpen(null)} />}
    </>
  );
}
