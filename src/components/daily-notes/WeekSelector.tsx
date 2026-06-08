"use client";

import { useEffect, useMemo } from "react";
import { startOfWeek, addDays, buildWeek } from "@/lib/dates";
import DayButton from "./DayButton";

type Props = {
  selectedDate: Date | null;
  onSelectDay: (d: Date) => void;
  onPrevDay: () => void;
  onNextDay: () => void;
};

export default function WeekSelector({
  selectedDate,
  onSelectDay,
  onPrevDay,
  onNextDay,
}: Props) {
  // Derive the week monday from the selected date
  const monday = useMemo(() => {
    const base = selectedDate ?? new Date();
    return startOfWeek(base);
  }, [selectedDate]);

  const days = buildWeek(monday);
  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);

  return (
    <div className="week-selector">
      <button
        className="week-chevron"
        onClick={onPrevDay}
        aria-label="Previous day"
      >
        ‹
      </button>
      <div className="week-days">
        {days.map((d) => (
          <DayButton
            key={d.toISOString()}
            date={d}
            selected={selectedDate}
            onSelect={onSelectDay}
          />
        ))}
      </div>
      <button
        className="week-chevron"
        onClick={onNextDay}
        aria-label="Next day"
      >
        ›
      </button>
    </div>
  );
}
