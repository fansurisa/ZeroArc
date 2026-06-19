"use client";

import { useState, useCallback, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { today, isToday, addDays, getDateKey } from "@/lib/dates";
import WeekSelector from "@/components/daily-notes/WeekSelector";
import NotesWorkspace from "@/components/daily-notes/NotesWorkspace";
import LiveDateTime from "@/components/LiveDateTime";
import { loadNote, saveNote } from "@/lib/daily-notes";
import { useSidebar } from "@/components/SidebarContext";

export default function DailyNotesClient() {
  const searchParams = useSearchParams();
  const dateParam = searchParams.get("date");
  const initialDate = dateParam ? new Date(dateParam + "T00:00:00") : today();

  const [selectedDate, setSelectedDate] = useState<Date>(initialDate);
  const [focusMode, setFocusMode] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const showGoToday = !isToday(selectedDate);
  const { setCollapsed, setPinned } = useSidebar();

  // Listen for global Ctrl+. shortcut (dispatched by GlobalShortcuts)
  useEffect(() => {
    function handleToggle() {
      setFocusMode((v) => !v);
    }
    function handleExit() {
      setFocusMode(false);
    }
    window.addEventListener("toggle-focus-mode", handleToggle);
    window.addEventListener("exit-focus-mode", handleExit);
    return () => {
      window.removeEventListener("toggle-focus-mode", handleToggle);
      window.removeEventListener("exit-focus-mode", handleExit);
    };
  }, []);

  // Hide sidebar + chrome when focus mode is active
  useEffect(() => {
    const root = document.documentElement;
    if (focusMode) {
      root.classList.add("focus-mode");
      // Collapse and unpin sidebar so focus mode always hides it
      setCollapsed(true);
      setPinned(false);
    } else {
      root.classList.remove("focus-mode");
      // Restore sidebar: collapsed only on mobile, expanded on desktop
      const isMobile = window.matchMedia("(max-width: 768px)").matches;
      setCollapsed(isMobile);
      // Restore pinned state from localStorage (if user had it pinned before focus mode)
      try {
        const stored = localStorage.getItem("zeroarc.sidebarPinned");
        if (stored === "true") setPinned(true);
      } catch {}
    }
    return () => root.classList.remove("focus-mode");
  }, [focusMode, setCollapsed, setPinned]);

  const dateKey = getDateKey(selectedDate);
  const [zenText, setZenText] = useState("");
  useEffect(() => {
    let cancelled = false;
    void loadNote(dateKey, "general").then((t) => {
      if (!cancelled) setZenText(t);
    });
    return () => {
      cancelled = true;
    };
  }, [dateKey]);

  function handleZenChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const v = e.target.value;
    setZenText(v);
    saveNote(dateKey, "general", v);
  }

  const handleNav = useCallback((d: Date) => {
    setSelectedDate(d);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    window.history.replaceState(null, "", `/daily-notes?date=${y}-${m}-${day}`);
  }, []);

  const handleGoToday = useCallback(() => {
    setSelectedDate(today());
    window.history.replaceState(null, "", "/daily-notes");
  }, []);

  const goPrev = useCallback(
    () => handleNav(addDays(selectedDate, -1)),
    [selectedDate, handleNav],
  );
  const goNext = useCallback(
    () => handleNav(addDays(selectedDate, 1)),
    [selectedDate, handleNav],
  );

  // Zen mode: full-screen textarea
  if (zenMode) {
    return (
      <div className="zen-mode">
        <div className="zen-topbar">
          <span className="zen-date">
            {selectedDate.toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </span>
          <button
            className="btn secondary"
            onClick={() => setZenMode(false)}
            style={{ fontSize: 12, padding: "5px 12px" }}
          >
            Exit Zen (Esc)
          </button>
        </div>
        <textarea
          className="zen-textarea"
          value={zenText}
          onChange={handleZenChange}
          placeholder="Write freely…"
          autoFocus
        />
      </div>
    );
  }

  const todayLabel = selectedDate.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="daily-notes-page">
      {/* Header */}
      <div className="dnp-page-header">
        {!focusMode ? (
          <Link
            href="/"
            className="btn secondary"
            style={{ padding: "7px 14px", fontSize: 13 }}
          >
            ← Back Home
          </Link>
        ) : (
          <div /> /* empty grid cell to keep title centered */
        )}
        <h2 className="dnp-page-title">Daily Notes</h2>
        <div className="dnp-page-actions">
          <label className="focus-toggle" title="Focus Mode (Ctrl+.)">
            <span className="focus-toggle-label">Focus Mode</span>
            <span className={`focus-toggle-track${focusMode ? " on" : ""}`}>
              <span className="focus-toggle-knob" />
            </span>
            <input
              type="checkbox"
              checked={focusMode}
              onChange={() => setFocusMode((v) => !v)}
              style={{ display: "none" }}
            />
          </label>
          <span className="zen-hint" title="Ctrl+. to toggle">
            Ctrl+.
          </span>
          <div className="dnp-header-divider" />
          <LiveDateTime compact />
        </div>
      </div>

      {/* Week selector — hidden in focus mode, show compact date label */}
      {focusMode ? (
        <div className="dnp-week-nav dnp-focus-date">
          <div className="dnp-week-center">
            <span className="dnp-focus-date-label">{todayLabel}</span>
          </div>
        </div>
      ) : (
        <div className="dnp-week-nav">
          <div className="dnp-week-center">
            <WeekSelector
              selectedDate={selectedDate}
              onSelectDay={handleNav}
              onPrevDay={goPrev}
              onNextDay={goNext}
            />
          </div>
          <div className="dnp-go-today-slot">
            <button
              className={`btn secondary go-today-btn${showGoToday ? "" : " hidden"}`}
              onClick={handleGoToday}
            >
              Go to Today
            </button>
          </div>
        </div>
      )}

      <NotesWorkspace selectedDate={selectedDate} focusMode={focusMode} />
    </div>
  );
}
