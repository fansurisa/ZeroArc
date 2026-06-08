"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarEvent,
  EVENTS_CHANGED,
  byDateTime,
  getEvents,
  todayKey,
} from "./calendar";

/**
 * Load all events from the API and keep them fresh: re-fetch after any mutation
 * (same tab via EVENTS_CHANGED) and when the window regains focus (cheap way to
 * stay roughly in sync across tabs without polling).
 */
export function useAllEvents(): CalendarEvent[] {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => {
      getEvents().then((e) => {
        if (alive) setEvents(e);
      });
    };
    load();
    window.addEventListener(EVENTS_CHANGED, load);
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      window.removeEventListener(EVENTS_CHANGED, load);
      window.removeEventListener("focus", load);
    };
  }, []);
  return events;
}

export function useEventsForDate(dateKey: string): CalendarEvent[] {
  const all = useAllEvents();
  return useMemo(
    () => all.filter((e) => e.date === dateKey).sort(byDateTime),
    [all, dateKey],
  );
}

export function useEventsInRange(
  startKey: string,
  endKey: string,
): CalendarEvent[] {
  const all = useAllEvents();
  return useMemo(
    () =>
      all
        .filter((e) => e.date >= startKey && e.date <= endKey)
        .sort(byDateTime),
    [all, startKey, endKey],
  );
}

export function useUpcomingEvents(limit = 5): CalendarEvent[] {
  const all = useAllEvents();
  return useMemo(() => {
    const today = todayKey();
    return all
      .filter((e) => !e.completed && e.date >= today)
      .sort(byDateTime)
      .slice(0, limit);
  }, [all, limit]);
}
