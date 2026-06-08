"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function GlobalShortcuts() {
  const router = useRouter();

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      // Ctrl+. → Focus Mode
      if ((e.ctrlKey || e.metaKey) && e.key === ".") {
        e.preventDefault();
        e.stopPropagation();
        if (window.location.pathname.startsWith("/daily-notes")) {
          window.dispatchEvent(new CustomEvent("toggle-focus-mode"));
        } else {
          router.push("/daily-notes");
        }
        return;
      }

      // Esc → exit Focus Mode if active
      if (e.key === "Escape") {
        window.dispatchEvent(new CustomEvent("exit-focus-mode"));
      }
    }
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [router]);

  return null;
}
