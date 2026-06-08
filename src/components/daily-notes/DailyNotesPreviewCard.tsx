"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { NotebookPen, ArrowUpRight } from "lucide-react";
import { getDateKey } from "@/lib/dates";
import WeekSelector from "./WeekSelector";

export default function DailyNotesPreviewCard() {
  const router = useRouter();
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  function openDay(d: Date) {
    const key = getDateKey(d);
    router.push(`/daily-notes?date=${key}`);
  }

  function openToday() {
    router.push("/daily-notes");
  }

  return (
    <div className="daily-notes-section">
      <div className="card daily-notes-card">
        <div className="daily-notes-card-header">
          <div>
            <h3>
              <NotebookPen /> Daily Notes
            </h3>
            <p>Jot down thoughts for any day. Quick, minimal, yours.</p>
          </div>
          <button className="btn secondary" onClick={openToday}>
            Open Notes
            <ArrowUpRight />
          </button>
        </div>
        <WeekSelector
          selectedDate={selectedDate}
          onSelectDay={openDay}
          onPrevDay={() => {}}
          onNextDay={() => {}}
        />
      </div>
    </div>
  );
}
