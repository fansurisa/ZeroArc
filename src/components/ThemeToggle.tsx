"use client";

import { useEffect, useState } from "react";
import { Sun, Moon } from "lucide-react";
import { useSidebar } from "./SidebarContext";

type Theme = "light" | "dark";

function getSystemTheme(): Theme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}
function getStoredTheme(): Theme | null {
  if (typeof window === "undefined") return null;
  const stored = localStorage.getItem("theme");
  if (stored === "light" || stored === "dark") return stored;
  return null;
}
function applyTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
}

export default function ThemeToggle() {
  const { collapsed } = useSidebar();
  const [theme, setTheme] = useState<Theme>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const current = getStoredTheme() ?? getSystemTheme();
    setTheme(current);
    applyTheme(current);
    setMounted(true);
  }, []);

  function toggle() {
    const next: Theme = theme === "light" ? "dark" : "light";
    setTheme(next);
    applyTheme(next);
    localStorage.setItem("theme", next);
  }

  const isDark = mounted && theme === "dark";
  const label = collapsed ? "" : isDark ? "Dark" : "Light";

  return (
    <button
      className={`sidebar-nav-item${collapsed ? " icon-only" : ""}`}
      onClick={toggle}
      aria-label="Toggle theme"
      title={`Theme: ${!mounted ? "light" : theme}`}
    >
      {isDark ? (
        <Moon className="sni-icon" />
      ) : (
        <Sun className="sni-icon" />
      )}
      <span className="sni-label">{label}</span>
    </button>
  );
}
