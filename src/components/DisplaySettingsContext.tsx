"use client";

import { createContext, useContext, useState, useEffect, ReactNode } from "react";

export type DisplaySettings = {
  density: number;                // 0=comfortable 1=normal 2=dense
  width: "wide" | "normal" | "narrow";
};

export const DISPLAY_DEFAULTS: DisplaySettings = {
  density: 1,
  width:   "normal",
};

const KEY = "zeroarc.display";

function load(): DisplaySettings {
  if (typeof window === "undefined") return DISPLAY_DEFAULTS;
  try { return { ...DISPLAY_DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; }
  catch { return DISPLAY_DEFAULTS; }
}

type CtxType = {
  s: DisplaySettings;
  set: <K extends keyof DisplaySettings>(k: K, v: DisplaySettings[K]) => void;
  reset: () => void;
};

const Ctx = createContext<CtxType>({ s: DISPLAY_DEFAULTS, set: () => {}, reset: () => {} });

export function DisplaySettingsProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<DisplaySettings>(DISPLAY_DEFAULTS);
  useEffect(() => { setS(load()); }, []);

  function set<K extends keyof DisplaySettings>(k: K, v: DisplaySettings[K]) {
    setS(prev => {
      const next = { ...prev, [k]: v };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  }

  function reset() {
    setS(DISPLAY_DEFAULTS);
    localStorage.setItem(KEY, JSON.stringify(DISPLAY_DEFAULTS));
  }

  return <Ctx.Provider value={{ s, set, reset }}>{children}</Ctx.Provider>;
}

export const useDisplaySettings = () => useContext(Ctx);
