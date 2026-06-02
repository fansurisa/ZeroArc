"use client";

import { useEffect, useState } from "react";

type Memory = { id: number; content: string; created_at: number };

export default function MemoryPage() {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [newMem, setNewMem] = useState("");

  async function load() {
    const m = await fetch("/api/memory").then((r) => r.json());
    setMemories(m);
  }
  useEffect(() => {
    load();
  }, []);

  async function add() {
    if (!newMem.trim()) return;
    await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: newMem }),
    });
    setNewMem("");
    load();
  }

  async function remove(id: number) {
    await fetch(`/api/memory?id=${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="container">
      <h2>🧠 Memory</h2>
      <p className="sub">
        Durable facts ZeroArc has learned about you. These are added to every
        chat so it stays personal. Learned automatically — you can also add or
        delete any.
      </p>

      <div className="row" style={{ marginBottom: 18 }}>
        <input
          className="input"
          style={{ flex: 1 }}
          placeholder="Add a memory manually… e.g. I prefer concise answers"
          value={newMem}
          onChange={(e) => setNewMem(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <button className="btn" onClick={add}>
          Add
        </button>
      </div>

      {memories.length === 0 ? (
        <p className="muted">
          Nothing remembered yet. Have a few chats and ZeroArc will start
          learning what matters.
        </p>
      ) : (
        memories.map((m) => (
          <div key={m.id} className="list-item">
            <span className="title">{m.content}</span>
            <button
              className="btn danger"
              onClick={() => remove(m.id)}
              style={{ padding: "6px 10px" }}
            >
              ✕
            </button>
          </div>
        ))
      )}
    </div>
  );
}
