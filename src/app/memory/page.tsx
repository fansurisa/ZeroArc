"use client";

import { useEffect, useState } from "react";
import { Brain, X, Pencil } from "lucide-react";

type Memory = { id: number; content: string; created_at: number };

export default function MemoryPage() {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [newMem, setNewMem] = useState("");
  const [editing, setEditing] = useState<Memory | null>(null);
  const [editVal, setEditVal] = useState("");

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

  function startEdit(m: Memory) {
    setEditing(m);
    setEditVal(m.content);
  }

  async function saveEdit() {
    if (!editing || !editVal.trim()) return;
    await fetch("/api/memory", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: editing.id, content: editVal }),
    });
    setEditing(null);
    setEditVal("");
    load();
  }

  return (
    <div className="container">
      <h2 className="page-title">
        <Brain size={22} /> Memory
      </h2>
      <p className="sub">Durable facts ZeroArc has learned about you.</p>

      <div className="row" style={{ marginBottom: 18 }}>
        <input
          className="input"
          style={{ flex: 1 }}
          placeholder="Add a memory manually…"
          value={newMem}
          onChange={(e) => setNewMem(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <button className="btn" onClick={add}>
          Add
        </button>
      </div>

      {memories.length === 0 ? (
        <p className="muted">Nothing remembered yet.</p>
      ) : (
        memories.map((m) => (
          <div key={m.id} className="mem-row">
            {editing?.id === m.id ? (
              <div className="row" style={{ flex: 1, gap: 8 }}>
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={editVal}
                  onChange={(e) => setEditVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveEdit();
                    if (e.key === "Escape") setEditing(null);
                  }}
                  autoFocus
                />
                <button
                  className="btn"
                  onClick={saveEdit}
                  style={{ padding: "8px 14px" }}
                >
                  Save
                </button>
                <button
                  className="btn secondary"
                  onClick={() => setEditing(null)}
                  style={{ padding: "8px 14px" }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <span
                  className="mem-text"
                  onClick={() => startEdit(m)}
                  title="Click to edit"
                >
                  {m.content}
                </span>
                <div className="mem-actions">
                  <button
                    className="mem-action-btn"
                    onClick={() => startEdit(m)}
                    title="Edit"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    className="mem-action-btn danger"
                    onClick={() => remove(m.id)}
                    title="Delete"
                  >
                    <X size={16} />
                  </button>
                </div>
              </>
            )}
          </div>
        ))
      )}
    </div>
  );
}
