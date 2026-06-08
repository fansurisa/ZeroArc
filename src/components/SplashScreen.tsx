"use client";

import { useEffect, useState } from "react";

/**
 * Premium-but-fast splash shown once per browser session.
 * Renders nothing on the server and on subsequent navigations, so it never
 * blocks repeat views. Respects prefers-reduced-motion via CSS.
 */
export default function SplashScreen() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem("zeroarc_splash_shown")) return;
    sessionStorage.setItem("zeroarc_splash_shown", "1");
    setShow(true);
    // Unmount just after the CSS fade-out completes (fade starts at 1250ms,
    // runs --duration-slow ≈ 460ms). Keeps the exit smooth, never "stuck".
    const t = setTimeout(() => setShow(false), 1850);
    return () => clearTimeout(t);
  }, []);

  if (!show) return null;

  return (
    <div className="splash" aria-hidden="true">
      <div className="splash-orbit" />
      <div className="splash-logo">ZeroArc</div>
      <div className="splash-line" />
      <div className="splash-tagline">Think · Remember · Act</div>
    </div>
  );
}
