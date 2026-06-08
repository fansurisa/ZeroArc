"use client";

import { useEffect, useRef, useState } from "react";

type MenuItem = {
  label: string;
  onClick: () => void;
  danger?: boolean;
};

type Props = {
  items: MenuItem[];
  children: React.ReactNode;
};

export default function ContextMenu({ items, children }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function close() {
      setOpen(false);
    }
    if (open) {
      document.addEventListener("click", close);
      document.addEventListener("keydown", close);
      return () => {
        document.removeEventListener("click", close);
        document.removeEventListener("keydown", close);
      };
    }
  }, [open]);

  function handleContext(e: React.MouseEvent) {
    e.preventDefault();
    setPos({ x: e.clientX, y: e.clientY });
    setOpen(true);
  }

  return (
    <div
      onContextMenu={handleContext}
      ref={ref}
      style={{ display: "contents" }}
    >
      {children}
      {open && (
        <div className="ctx-overlay" onClick={() => setOpen(false)}>
          <div
            className="ctx-menu"
            style={{ left: pos.x, top: pos.y }}
            onClick={(e) => e.stopPropagation()}
          >
            {items.map((item, i) => (
              <button
                key={i}
                className={`ctx-item${item.danger ? " danger" : ""}`}
                onClick={() => {
                  item.onClick();
                  setOpen(false);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
