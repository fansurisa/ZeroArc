"use client";

import { useEffect, useState } from "react";

type Props = { compact?: boolean };

export default function LiveDateTime({ compact = false }: Props) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!now)
    return <div className={`live-datetime${compact ? " compact" : ""}`} />;

  const timeStr = now.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  const dateStr = compact
    ? now.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : now.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className={`live-datetime${compact ? " compact" : ""}`}>
      <div className="ldt-row">
        <svg className="second-ring" viewBox="0 0 24 24" width="16" height="16">
          <circle className="second-ring-track" cx="12" cy="12" r="9" />
          <circle className="second-ring-fill" cx="12" cy="12" r="9" />
        </svg>
        <span className="ldt-time">{timeStr}</span>
        <span className="ldt-tz">· {tz}</span>
      </div>
      <span className="ldt-date">{dateStr}</span>
    </div>
  );
}
