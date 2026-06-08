"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useCallback,
  ReactNode,
} from "react";

type SidebarContextType = {
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  toggle: () => void;
  pinned: boolean;
  setPinned: (v: boolean) => void;
  togglePin: () => void;
};

const SidebarContext = createContext<SidebarContextType>({
  collapsed: false,
  setCollapsed: () => {},
  toggle: () => {},
  pinned: false,
  setPinned: () => {},
  togglePin: () => {},
});

// Runs before paint on the client (no flash), no-ops on the server.
const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [pinned, setPinnedState] = useState(false);

  const toggle = () => setCollapsed((v) => !v);

  const setPinned = useCallback((v: boolean) => {
    setPinnedState(v);
    try {
      localStorage.setItem("zeroarc.sidebarPinned", String(v));
    } catch {}
  }, []);

  const togglePin = useCallback(() => {
    setPinnedState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("zeroarc.sidebarPinned", String(next));
      } catch {}
      return next;
    });
  }, []);

  useIsoLayoutEffect(() => {
    const isMobile = window.matchMedia("(max-width: 768px)").matches;
    if (isMobile) {
      setCollapsed(true);
      // Pin is not supported on mobile — reset to false
      setPinned(false);
    } else {
      // Restore pinned state from localStorage
      try {
        const stored = localStorage.getItem("zeroarc.sidebarPinned");
        if (stored === "true") setPinnedState(true);
      } catch {}
    }
  }, []);

  return (
    <SidebarContext.Provider
      value={{ collapsed, setCollapsed, toggle, pinned, setPinned, togglePin }}
    >
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar() {
  return useContext(SidebarContext);
}
