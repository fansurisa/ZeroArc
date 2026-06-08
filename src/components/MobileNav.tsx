"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  MessageSquarePlus,
  CalendarDays,
  NotebookPen,
  Settings,
} from "lucide-react";

const ITEMS = [
  { href: "/", label: "Home", Icon: Home, match: (p: string) => p === "/" },
  {
    href: "/chat/new",
    label: "New chat",
    Icon: MessageSquarePlus,
    match: (p: string) => p.startsWith("/chat"),
  },
  {
    href: "/calendar",
    label: "Calendar",
    Icon: CalendarDays,
    match: (p: string) => p.startsWith("/calendar"),
  },
  {
    href: "/daily-notes",
    label: "Notes",
    Icon: NotebookPen,
    match: (p: string) => p.startsWith("/daily-notes"),
  },
  {
    href: "/settings",
    label: "Settings",
    Icon: Settings,
    match: (p: string) => p.startsWith("/settings"),
  },
];

/** Floating bottom navigation bar — mobile only (hidden on desktop via CSS). */
export default function MobileNav() {
  const pathname = usePathname() || "/";
  return (
    <nav className="mobile-nav" aria-label="Primary">
      {ITEMS.map(({ href, label, Icon, match }) => (
        <Link
          key={href}
          href={href}
          className={`mobile-nav-item${match(pathname) ? " active" : ""}`}
        >
          <Icon size={20} />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
