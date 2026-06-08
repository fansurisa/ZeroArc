"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import {
  Brain,
  Clock,
  CheckCircle2,
  Archive,
  X,
  Pencil,
  Plus,
  Calendar,
  ArrowRightLeft,
  MoreHorizontal,
  RotateCcw,
  AlertCircle,
} from "lucide-react";

type MemoryKind = "temporary" | "fundamental";
type MemoryStatus = "active" | "expired" | "completed";

type Memory = {
  id: number;
  content: string;
  kind: MemoryKind;
  expires_at: number | null;
  status: MemoryStatus;
  completed_at: number | null;
  created_at: number;
};

const QUICK_EXPIRY = [
  { label: "+1 day", days: 1 },
  { label: "+3 days", days: 3 },
  { label: "+7 days", days: 7 },
  { label: "+30 days", days: 30 },
];

function formatDate(ts: number | null): string {
  if (!ts) return "No expiry";
  const d = new Date(ts);
  const now = Date.now();
  const diffMs = d.getTime() - now;
  const diffDays = Math.ceil(diffMs / 86_400_000);
  if (diffDays < 0) return `Expired ${Math.abs(diffDays)}d ago`;
  if (diffDays === 0) return "Expires today";
  if (diffDays === 1) return "Expires tomorrow";
  if (diffDays <= 7) return `Expires in ${diffDays} days`;
  if (diffDays <= 30) return `Expires in ${Math.ceil(diffDays / 7)} weeks`;
  return `Expires ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

function formatDateFull(ts: number): string {
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function MemoryPage() {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [tab, setTab] = useState<MemoryKind>("temporary");
  const [showArchived, setShowArchived] = useState(false);
  const [newMem, setNewMem] = useState("");
  const [newKind, setNewKind] = useState<MemoryKind | "auto">("auto");
  const [newExpiry, setNewExpiry] = useState<number | null>(null);
  const [detected, setDetected] = useState<{
    kind: MemoryKind;
    expires_at: number | null;
  } | null>(null);
  const [editing, setEditing] = useState<Memory | null>(null);
  const [editVal, setEditVal] = useState("");
  const [actionMenu, setActionMenu] = useState<number | null>(null);
  const [showCustomDate, setShowCustomDate] = useState(false);
  const [customDate, setCustomDate] = useState("");
  const [toast, setToast] = useState<{
    message: string;
    kind: "success" | "error";
  } | null>(null);
  // Expiry picker for when moving Fundamental → Temporary with no expiry
  const [expiryPicker, setExpiryPicker] = useState<{
    id: number;
    content: string;
  } | null>(null);
  const classifyTimeout = useRef<ReturnType<typeof setTimeout>>();
  const actionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!actionMenu) return;
    const handler = (e: MouseEvent) => {
      if (actionRef.current && !actionRef.current.contains(e.target as Node)) {
        setActionMenu(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [actionMenu]);

  const showToast = (
    message: string,
    kind: "success" | "error" = "success",
  ) => {
    setToast({ message, kind });
    setTimeout(() => setToast(null), 3000);
  };

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    params.set("kind", tab);
    params.set("status", showArchived ? "archived" : "active-only");
    const m = await fetch(`/api/memory?${params}`).then((r) => r.json());
    setMemories(m);
  }, [tab, showArchived]);

  useEffect(() => {
    load();
  }, [load]);

  // Auto-classify as user types
  useEffect(() => {
    if (!newMem.trim() || newKind !== "auto") {
      setDetected(null);
      return;
    }
    clearTimeout(classifyTimeout.current);
    classifyTimeout.current = setTimeout(async () => {
      const r = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "classify", content: newMem }),
      }).then((x) => x.json());
      setDetected(r);
    }, 400);
    return () => clearTimeout(classifyTimeout.current);
  }, [newMem, newKind]);

  const add = async () => {
    if (!newMem.trim()) return;
    const body: Record<string, unknown> = { content: newMem };
    if (newKind !== "auto") body.kind = newKind;
    if (newExpiry) body.expires_at = newExpiry;

    const r = await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((x) => x.json());

    if (r.ok) {
      setNewMem("");
      setNewKind("auto");
      setNewExpiry(null);
      setDetected(null);
      showToast("Memory added");
      load();
    }
  };

  const remove = async (id: number) => {
    await fetch(`/api/memory?id=${id}`, { method: "DELETE" });
    showToast("Memory deleted");
    load();
  };

  const startEdit = (m: Memory) => {
    setEditing(m);
    setEditVal(m.content);
  };

  const saveEdit = async () => {
    if (!editing || !editVal.trim()) return;
    await fetch("/api/memory", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: editing.id, content: editVal }),
    });
    setEditing(null);
    setEditVal("");
    showToast("Memory updated");
    load();
  };

  const moveItem = async (id: number, targetKind: MemoryKind) => {
    setActionMenu(null);

    // If moving to Temporary with no expiry, show the expiry picker first
    if (targetKind === "temporary") {
      const mem = memories.find((m) => m.id === id);
      if (mem && !mem.expires_at) {
        setExpiryPicker({ id, content: mem.content });
        return;
      }
    }

    await doMove(id, targetKind);
  };

  const doMove = async (id: number, targetKind: MemoryKind) => {
    try {
      const r = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "move", id, kind: targetKind }),
      }).then((x) => x.json());

      if (r.ok) {
        const label = targetKind === "temporary" ? "Temporary" : "Fundamental";
        showToast(`Moved to ${label}`);
        load();
      } else {
        showToast("Failed to move memory", "error");
      }
    } catch {
      showToast("Failed to move memory", "error");
    }
  };

  const confirmExpiryAndMove = async (days: number | null) => {
    if (!expiryPicker) return;
    const { id } = expiryPicker;

    // First set expiry, then move
    if (days !== null) {
      await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "extend",
          id,
          days,
        }),
      });
    }

    setExpiryPicker(null);
    await doMove(id, "temporary");
  };

  const extendItem = async (id: number, days: number) => {
    const r = await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "extend", id, days }),
    }).then((x) => x.json());
    setActionMenu(null);
    if (r.ok) {
      showToast(`Expiry extended by ${days} day${days > 1 ? "s" : ""}`);
      load();
    }
  };

  const setCustomExpiry = async (id: number) => {
    if (!customDate) return;
    const ts = new Date(customDate + "T23:59:59").getTime();
    await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set-expiry", id, expires_at: ts }),
    });
    setShowCustomDate(false);
    setCustomDate("");
    setActionMenu(null);
    showToast("Expiry updated");
    load();
  };

  const markDoneItem = async (id: number) => {
    await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark-done", id }),
    });
    setActionMenu(null);
    showToast("Marked as done");
    load();
  };

  const markActiveItem = async (id: number) => {
    await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark-active", id }),
    });
    setActionMenu(null);
    showToast("Reactivated");
    load();
  };

  const migrateExisting = async () => {
    const r = await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "migrate" }),
    }).then((x) => x.json());
    if (r.moved > 0 || r.kept > 0) {
      showToast(`${r.moved} moved to Temporary, ${r.kept} kept as Fundamental`);
    } else {
      showToast("All memories already classified");
    }
    load();
  };

  const effectiveKind =
    newKind === "auto" && detected
      ? detected.kind
      : newKind === "auto"
        ? "fundamental"
        : newKind;
  const effectiveExpiry =
    newKind === "auto" && detected ? detected.expires_at : newExpiry;

  const activeMemories = memories.filter((m) => m.status === "active");
  const archivedCount = memories.length - activeMemories.length;

  const isExpired = (m: Memory) =>
    m.status === "expired" ||
    (m.status === "active" &&
      m.expires_at !== null &&
      m.expires_at < Date.now());

  const getStatusLabel = (m: Memory) => {
    if (m.status === "completed") return "Done";
    if (isExpired(m)) return "Expired";
    if (m.status === "active") return "Active";
    return m.status;
  };

  const getStatusClass = (m: Memory) => {
    if (m.status === "completed") return "mem-status-done";
    if (isExpired(m)) return "mem-status-expired";
    return "mem-status-active";
  };

  return (
    <div className="container">
      {/* Toast notification */}
      {toast && (
        <div
          className={`mem-toast ${toast.kind === "error" ? "mem-toast-error" : ""}`}
        >
          {toast.kind === "error" ? (
            <AlertCircle size={14} />
          ) : (
            <CheckCircle2 size={14} />
          )}
          {toast.message}
        </div>
      )}

      {/* Expiry picker modal for move-to-temporary */}
      {expiryPicker && (
        <div
          className="mem-expiry-picker-overlay"
          onClick={() => setExpiryPicker(null)}
        >
          <div
            className="mem-expiry-picker"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="mem-expiry-picker-title">
              Set expiry for &ldquo;{expiryPicker.content}&rdquo;
            </p>
            <p className="muted" style={{ fontSize: 12, marginBottom: 12 }}>
              Temporary memories need an expiry date. Choose one:
            </p>
            <div className="mem-expiry-picker-options">
              {QUICK_EXPIRY.map((qe) => (
                <button
                  key={qe.label}
                  className="btn"
                  onClick={() => confirmExpiryAndMove(qe.days)}
                >
                  <Calendar size={14} /> {qe.label}
                </button>
              ))}
              <button
                className="btn secondary"
                onClick={() => confirmExpiryAndMove(null)}
              >
                No expiry
              </button>
            </div>
            <button
              className="btn secondary sm"
              style={{ marginTop: 12, width: "100%" }}
              onClick={() => setExpiryPicker(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="mem-header">
        <div>
          <h2 className="page-title">
            <Brain size={22} /> Memory
          </h2>
          <p className="sub">
            Temporary items track tasks and deadlines. Fundamental items store
            durable knowledge about you.
          </p>
        </div>
        <button
          className="btn secondary sm"
          onClick={migrateExisting}
          title="Review and classify existing memories into Temporary vs Fundamental"
        >
          Review memories
        </button>
      </div>

      {/* ── Tabs ── */}
      <div className="mem-tabs">
        <button
          className={`mem-tab ${tab === "temporary" ? "active" : ""}`}
          onClick={() => {
            setTab("temporary");
            setShowArchived(false);
          }}
        >
          <Clock size={16} />
          Temporary
        </button>
        <button
          className={`mem-tab ${tab === "fundamental" ? "active" : ""}`}
          onClick={() => {
            setTab("fundamental");
            setShowArchived(false);
          }}
        >
          <Brain size={16} />
          Fundamental
        </button>
      </div>

      {/* ── Add new ── */}
      <div className="mem-add-section">
        <div className="row" style={{ gap: 8, marginBottom: 8 }}>
          <input
            className="input"
            style={{ flex: 1 }}
            placeholder={
              tab === "temporary"
                ? "Add a task, reminder, or time-sensitive fact…"
                : "Add durable knowledge about yourself…"
            }
            value={newMem}
            onChange={(e) => setNewMem(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                add();
              }
            }}
          />
          <select
            className="input mem-kind-select"
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as MemoryKind | "auto")}
            title="Memory type"
          >
            <option value="auto">Auto</option>
            <option value="temporary">Temporary</option>
            <option value="fundamental">Fundamental</option>
          </select>
          <button className="btn" onClick={add} disabled={!newMem.trim()}>
            <Plus size={16} /> Add
          </button>
        </div>

        {/* Classification preview */}
        {newMem.trim() && newKind === "auto" && detected && (
          <div className="mem-classify-hint">
            Detected:{" "}
            <span
              className={`mem-badge mem-badge-${
                detected.kind === "temporary" ? "temp" : "fund"
              }`}
            >
              {detected.kind === "temporary" ? "Temporary" : "Fundamental"}
            </span>
            {detected.expires_at && (
              <span className="mem-expiry-hint">
                · {formatDate(detected.expires_at)}
              </span>
            )}
            <span className="muted" style={{ fontSize: 11 }}>
              (override with dropdown)
            </span>
          </div>
        )}

        {/* Quick expiry for temporary */}
        {effectiveKind === "temporary" && newMem.trim() && (
          <div className="mem-quick-expiry">
            <span className="muted" style={{ fontSize: 12 }}>
              Expiry:
            </span>
            {QUICK_EXPIRY.map((qe) => (
              <button
                key={qe.label}
                className={`mem-expiry-chip ${
                  effectiveExpiry &&
                  Math.abs(
                    effectiveExpiry - (Date.now() + qe.days * 86_400_000),
                  ) < 60_000
                    ? "active"
                    : ""
                }`}
                onClick={() => setNewExpiry(Date.now() + qe.days * 86_400_000)}
              >
                {qe.label}
              </button>
            ))}
            <button
              className={`mem-expiry-chip ${
                newExpiry === null && !detected?.expires_at ? "active" : ""
              }`}
              onClick={() => setNewExpiry(null)}
            >
              None
            </button>
            <input
              type="date"
              className="input mem-date-input"
              value={
                newExpiry ? new Date(newExpiry).toISOString().slice(0, 10) : ""
              }
              onChange={(e) => {
                if (e.target.value) {
                  setNewExpiry(
                    new Date(e.target.value + "T23:59:59").getTime(),
                  );
                }
              }}
              title="Custom date"
            />
          </div>
        )}
      </div>

      {/* ── Archived toggle ── */}
      <div className="mem-archive-toggle">
        <button
          className={`btn sm ${showArchived ? "secondary" : ""}`}
          onClick={() => setShowArchived(!showArchived)}
        >
          {showArchived ? (
            <>
              <RotateCcw size={14} /> Show active
            </>
          ) : (
            <>
              <Archive size={14} /> Archived / Expired
              {archivedCount > 0 && (
                <span className="mem-count-badge">{archivedCount}</span>
              )}
            </>
          )}
        </button>
      </div>

      {/* ── Memory list ── */}
      {memories.length === 0 ? (
        <p className="muted" style={{ textAlign: "center", padding: "32px 0" }}>
          {showArchived
            ? "No archived or expired items."
            : tab === "temporary"
              ? "No active temporary items. Add tasks, reminders, or deadlines above."
              : "No fundamental memories yet. Add stable facts about yourself above."}
        </p>
      ) : (
        memories.map((m) => (
          <div
            key={m.id}
            className={`mem-row ${isExpired(m) ? "mem-row-expired" : ""} ${
              m.status === "completed" ? "mem-row-done" : ""
            }`}
          >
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
                  style={{ padding: "6px 12px" }}
                >
                  Save
                </button>
                <button
                  className="btn secondary"
                  onClick={() => setEditing(null)}
                  style={{ padding: "6px 12px" }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <div className="mem-content-area">
                  <span
                    className="mem-text"
                    onClick={() => startEdit(m)}
                    title="Click to edit"
                  >
                    {m.content}
                  </span>
                  <div className="mem-meta">
                    <span
                      className={`mem-badge mem-badge-${
                        m.kind === "temporary" ? "temp" : "fund"
                      }`}
                    >
                      {m.kind === "temporary" ? "Temporary" : "Fundamental"}
                    </span>
                    {m.kind === "temporary" && (
                      <span
                        className={`mem-expiry ${
                          isExpired(m) ? "mem-expiry-expired" : ""
                        }`}
                        title={
                          m.expires_at
                            ? formatDateFull(m.expires_at)
                            : "No expiry set"
                        }
                      >
                        <Clock size={11} />{" "}
                        {m.expires_at ? formatDate(m.expires_at) : "No expiry"}
                      </span>
                    )}
                    <span className={`mem-status-badge ${getStatusClass(m)}`}>
                      {getStatusLabel(m)}
                    </span>
                    {m.completed_at && (
                      <span className="mem-done-date muted">
                        Completed {formatDate(m.completed_at)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="mem-actions">
                  <button
                    className="mem-action-btn"
                    onClick={() => startEdit(m)}
                    title="Edit"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    className="mem-action-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActionMenu(actionMenu === m.id ? null : m.id);
                    }}
                    title="More actions"
                  >
                    <MoreHorizontal size={14} />
                  </button>
                </div>

                {/* Action menu dropdown */}
                {actionMenu === m.id && (
                  <div className="mem-action-menu" ref={actionRef}>
                    {m.status === "active" && !isExpired(m) && (
                      <>
                        {m.kind === "temporary" ? (
                          <button
                            className="mem-action-item"
                            onClick={() => moveItem(m.id, "fundamental")}
                          >
                            <ArrowRightLeft size={14} /> Move to Fundamental
                          </button>
                        ) : (
                          <button
                            className="mem-action-item"
                            onClick={() => moveItem(m.id, "temporary")}
                          >
                            <ArrowRightLeft size={14} /> Move to Temporary
                          </button>
                        )}
                        {m.kind === "temporary" && (
                          <>
                            <div className="mem-action-divider" />
                            <div className="mem-action-label">
                              Extend expiry
                            </div>
                            {QUICK_EXPIRY.map((qe) => (
                              <button
                                key={qe.label}
                                className="mem-action-item"
                                onClick={() => extendItem(m.id, qe.days)}
                              >
                                <Calendar size={14} /> {qe.label}
                              </button>
                            ))}
                            <button
                              className="mem-action-item"
                              onClick={() => {
                                setShowCustomDate(true);
                                setCustomDate("");
                              }}
                            >
                              <Calendar size={14} /> Custom date…
                            </button>
                            {showCustomDate && (
                              <div className="mem-custom-date">
                                <input
                                  type="date"
                                  className="input"
                                  value={customDate}
                                  onChange={(e) =>
                                    setCustomDate(e.target.value)
                                  }
                                />
                                <button
                                  className="btn sm"
                                  onClick={() => setCustomExpiry(m.id)}
                                >
                                  Set
                                </button>
                              </div>
                            )}
                            <div className="mem-action-divider" />
                            <button
                              className="mem-action-item"
                              onClick={() => markDoneItem(m.id)}
                            >
                              <CheckCircle2 size={14} /> Mark as done
                            </button>
                          </>
                        )}
                      </>
                    )}
                    {(isExpired(m) || m.status === "completed") && (
                      <button
                        className="mem-action-item"
                        onClick={() => markActiveItem(m.id)}
                      >
                        <RotateCcw size={14} /> Reactivate
                      </button>
                    )}
                    <div className="mem-action-divider" />
                    <button
                      className="mem-action-item danger"
                      onClick={() => {
                        remove(m.id);
                        setActionMenu(null);
                      }}
                    >
                      <X size={14} /> Delete permanently
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ))
      )}
    </div>
  );
}
