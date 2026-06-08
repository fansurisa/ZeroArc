import { Suspense } from "react";
import DailyNotesClient from "./DailyNotesClient";

export const dynamic = "force-dynamic";

export default function DailyNotesPage() {
  return (
    <Suspense fallback={<div className="daily-notes-page" />}>
      <DailyNotesClient />
    </Suspense>
  );
}
