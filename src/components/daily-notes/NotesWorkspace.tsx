"use client";

import { addDays } from "@/lib/dates";
import NoteColumn from "./NoteColumn";

type Props = {
  selectedDate: Date;
  focusMode: boolean;
};

export default function NotesWorkspace({ selectedDate, focusMode }: Props) {
  const prev = addDays(selectedDate, -1);
  const next = addDays(selectedDate, 1);

  return (
    <div className={`nw-columns${focusMode ? " focus-single" : ""}`}>
      {focusMode ? (
        <NoteColumn date={selectedDate} isFocused />
      ) : (
        <>
          <NoteColumn date={prev} isFocused={false} />
          <NoteColumn date={selectedDate} isFocused />
          <NoteColumn date={next} isFocused={false} />
        </>
      )}
    </div>
  );
}
