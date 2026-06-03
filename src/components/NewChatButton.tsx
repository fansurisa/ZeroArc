"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MessageSquarePlus } from "lucide-react";

export default function NewChatButton({
  variant = "button",
  label = "+ New Chat",
}: {
  variant?: "button" | "card";
  label?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  function start() {
    setLoading(true);
    router.push("/chat/new");
  }

  if (variant === "card") {
    return (
      <button
        className="action"
        onClick={start}
        disabled={loading}
        style={{ textAlign: "left" }}
      >
        <div className="big">
          <MessageSquarePlus />
          {loading ? "Starting…" : "New Chat"}
        </div>
        <div className="small">Talk to your AI — it remembers you</div>
      </button>
    );
  }

  return (
    <button className="btn" onClick={start} disabled={loading}>
      {loading ? "Starting…" : label}
    </button>
  );
}
