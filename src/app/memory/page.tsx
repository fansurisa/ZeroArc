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
  Zap,
  ShieldCheck,
  ShieldAlert,
  ShieldQuestion,
  Sparkles,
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

type CleanupSuggestionType = "merge" | "archive" | "keep" | "needs_review";
type CleanupConfidence = "high" | "medium" | "low";

type MemoryCleanupSuggestion = {
  id: string;
  type: CleanupSuggestionType;
  confidence: CleanupConfidence;
  reason: string;
  memoryIds: number[];
  suggestedMemory?: {
    content: string;
    kind: MemoryKind;
    expires_at: number | null;
    status: "active";
  };
};

type MemoryCleanupAnalysis = {
  suggestions: MemoryCleanupSuggestion[];
  stats: {
    totalAnalyzed: number;
    lowValueCount: number;
    duplicateGroupCount: number;
    llmRefined: boolean;
    llmSkippedReason?: string;
  };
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
  const [analysis, setAnalysis] = useState<MemoryCleanupAnalysis | null>(null);
  const [selectedActions, setSelectedActions] = useState<Set<string>>(
    new Set(),
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [cleanupGroups, setCleanupGroups] = useState<
    { members: Memory[]; suggestedContent: string }[] | null
  >(null);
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
    const body: Record<string, unknown> = { content: newMem, source: "manual" };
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
    } else if (r.reason === "duplicate") {
      showToast("Skipped duplicate memory", "error");
    } else if (r.reason === "low-value") {
      showToast("Skipped low-value memory", "error");
    } else {
      showToast("Failed to add memory", "error");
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
    if (r.moved > 0 || r.kept > 0 || r.archived > 0) {
      const parts = [
        `${r.moved} moved to Temporary`,
        `${r.kept} kept`,
        `${r.archived || 0} archived`,
      ];
      showToast(parts.join(", "));
    } else {
      showToast("All memories already classified");
    }
    load();
  };

  // ── Intelligent Cleanup (v2): API + LLM-assisted ──
  const scanDuplicates = async () => {
    setAnalyzing(true);
    setAnalysis(null);
    setSelectedActions(new Set());
    try {
      const r = await fetch("/api/memory/cleanup/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useLLM: true }),
      }).then((x) => x.json());
      if (r.error) {
        showToast(r.error, "error");
        return;
      }
      if (r.suggestions?.length) {
        setAnalysis(r);
        // Pre-select all "high" confidence suggestions
        const highConf = new Set<string>();
        for (const s of r.suggestions) {
          if (s.confidence === "high") highConf.add(s.id);
        }
        setSelectedActions(highConf);
      } else {
        showToast("No cleanup suggestions found — memories look clean!");
      }
    } catch (e: any) {
      showToast(e?.message || "Analysis failed", "error");
    } finally {
      setAnalyzing(false);
    }
  };

  const toggleSuggestion = (id: string) => {
    setSelectedActions((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const applySelectedActions = async () => {
    if (!analysis) return;
    setApplying(true);
    try {
      const actionsToApply = analysis.suggestions
        .filter(
          (s) =>
            selectedActions.has(s.id) &&
            s.type !== "keep" &&
            s.type !== "needs_review",
        )
        .map((s) => ({
          suggestionId: s.id,
          memoryIds: s.memoryIds,
          action: s.type as "merge" | "archive",
          keepContent: s.suggestedMemory?.content,
        }));

      if (actionsToApply.length === 0) {
        showToast("No actions selected");
        return;
      }

      const r = await fetch("/api/memory/cleanup/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actions: actionsToApply }),
      }).then((x) => x.json());

      if (r.error) {
        showToast(r.error, "error");
        return;
      }

      const parts: string[] = [];
      if (r.merged > 0) parts.push(`${r.merged} merged`);
      if (r.archived > 0) parts.push(`${r.archived} archived`);
      if (r.errors?.length) parts.push(`${r.errors.length} failed`);
      showToast(parts.length > 0 ? parts.join(", ") : "Cleanup applied");

      setAnalysis(null);
      setSelectedActions(new Set());
      load();
    } catch (e: any) {
      showToast(e?.message || "Apply failed", "error");
    } finally {
      setApplying(false);
    }
  };

  const dismissAnalysis = () => {
    setAnalysis(null);
    setSelectedActions(new Set());
  };

  // ── Legacy cleanup (kept for backward compat) ──
  const mergeDuplicates = async (groupIdx: number) => {
    const group = cleanupGroups?.[groupIdx];
    if (!group) return;
    const confirmedIds = group.members.map((m) => m.id);
    await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cleanup", confirmedIds }),
    });
    const newGroups = cleanupGroups.filter((_, i) => i !== groupIdx);
    if (newGroups.length === 0) {
      setCleanupGroups(null);
      showToast("Duplicates merged");
    } else {
      setCleanupGroups(newGroups);
      showToast("Group merged");
    }
    load();
  };

  const archiveDuplicates = async (groupIdx: number) => {
    const group = cleanupGroups?.[groupIdx];
    if (!group) return;
    const archiveIds = group.members.map((m) => m.id);
    await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cleanup", archiveIds }),
    });
    const newGroups = cleanupGroups.filter((_, i) => i !== groupIdx);
    if (newGroups.length === 0) {
      setCleanupGroups(null);
      showToast("Duplicates archived");
    } else {
      setCleanupGroups(newGroups);
      showToast("Group archived");
    }
    load();
  };

  const mergeAllDuplicates = async () => {
    for (const group of cleanupGroups || []) {
      await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "cleanup",
          confirmedIds: group.members.map((m) => m.id),
        }),
      });
    }
    setCleanupGroups(null);
    showToast("All duplicates merged");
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
        <div style={{ display: "flex", gap: 8 }}>
          <button
            className="btn secondary sm"
            onClick={scanDuplicates}
            disabled={analyzing}
            title="Scan all active memories for duplicates, low-value meta items, and redundancy"
          >
            {analyzing ? (
              <>
                <Sparkles size={14} className="spin" /> Analyzing…
              </>
            ) : (
              <>
                <Sparkles size={14} /> Clean up duplicates
              </>
            )}
          </button>
          <button
            className="btn secondary sm"
            onClick={migrateExisting}
            title="Review and classify existing memories into Temporary vs Fundamental"
          >
            Review memories
          </button>
        </div>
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

      {/* ── Intelligent cleanup analysis (v2) ── */}
      {analysis && analysis.suggestions.length > 0 && (
        <div
          style={{
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            padding: 16,
            marginBottom: 20,
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <div>
              <strong style={{ color: "var(--text)", fontSize: 14 }}>
                <Sparkles size={16} style={{ marginRight: 6 }} />
                Cleanup analysis — {analysis.suggestions.length} suggestion
                {analysis.suggestions.length > 1 ? "s" : ""}
              </strong>
              {analysis.stats.llmRefined && (
                <span
                  style={{
                    fontSize: 11,
                    color: "var(--accent)",
                    marginLeft: 12,
                  }}
                >
                  <Zap size={11} /> LLM-refined
                </span>
              )}
              {analysis.stats.llmSkippedReason && (
                <span
                  style={{
                    fontSize: 11,
                    color: "var(--muted)",
                    marginLeft: 12,
                  }}
                  title={analysis.stats.llmSkippedReason}
                >
                  (deterministic only — LLM skipped)
                </span>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className="btn sm"
                onClick={applySelectedActions}
                disabled={applying || selectedActions.size === 0}
              >
                {applying
                  ? "Applying…"
                  : `Apply ${selectedActions.size} selected`}
              </button>
              <button className="btn secondary sm" onClick={dismissAnalysis}>
                Dismiss
              </button>
            </div>
          </div>

          {/* Stats bar */}
          <div
            style={{
              display: "flex",
              gap: 16,
              marginBottom: 14,
              fontSize: 12,
              color: "var(--muted)",
            }}
          >
            <span>{analysis.stats.totalAnalyzed} memories analyzed</span>
            {analysis.stats.lowValueCount > 0 && (
              <span style={{ color: "#d97706" }}>
                · {analysis.stats.lowValueCount} low-value detected
              </span>
            )}
            {analysis.stats.duplicateGroupCount > 0 && (
              <span style={{ color: "var(--accent)" }}>
                · {analysis.stats.duplicateGroupCount} duplicate groups
              </span>
            )}
          </div>

          {/* Suggestions list */}
          {analysis.suggestions.map((sug) => {
            const isSelected = selectedActions.has(sug.id);
            const memTexts = sug.memoryIds
              .map((id) => {
                const m = memories.find((mm) => mm.id === id);
                return m ? m.content : `[deleted #${id}]`;
              })
              .filter(Boolean);

            // Badge colors
            const typeColors: Record<CleanupSuggestionType, string> = {
              merge: "var(--accent)",
              archive: "#d97706",
              keep: "var(--success, #22c55e)",
              needs_review: "#ef4444",
            };
            const confidenceIcons: Record<
              CleanupConfidence,
              typeof ShieldCheck
            > = {
              high: ShieldCheck,
              medium: ShieldAlert,
              low: ShieldQuestion,
            };
            const ConfIcon = confidenceIcons[sug.confidence];

            return (
              <div
                key={sug.id}
                style={{
                  border: `1px solid ${isSelected ? typeColors[sug.type] : "var(--border)"}`,
                  borderRadius: 8,
                  padding: 12,
                  marginBottom: 8,
                  background: isSelected
                    ? `${typeColors[sug.type]}08`
                    : "transparent",
                  cursor: "pointer",
                  transition: "border-color 0.15s",
                }}
                onClick={() => toggleSuggestion(sug.id)}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    marginBottom: 8,
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    {/* Checkbox */}
                    <div
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 4,
                        border: `2px solid ${isSelected ? typeColors[sug.type] : "var(--muted)"}`,
                        background: isSelected
                          ? typeColors[sug.type]
                          : "transparent",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        color: "#fff",
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      {isSelected && "✓"}
                    </div>

                    {/* Type badge */}
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        textTransform: "uppercase",
                        padding: "2px 6px",
                        borderRadius: 4,
                        background: `${typeColors[sug.type]}20`,
                        color: typeColors[sug.type],
                      }}
                    >
                      {sug.type === "needs_review" ? "Review" : sug.type}
                    </span>

                    {/* Confidence badge */}
                    <span title={`Confidence: ${sug.confidence}`}>
                      <ConfIcon
                        size={14}
                        style={{ color: typeColors[sug.type] }}
                      />
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        color: "var(--muted)",
                      }}
                    >
                      {sug.confidence}
                    </span>
                  </div>

                  <span style={{ fontSize: 11, color: "var(--muted)" }}>
                    {sug.memoryIds.length} memorie
                    {sug.memoryIds.length > 1 ? "s" : ""}
                  </span>
                </div>

                {/* Reason */}
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--muted)",
                    marginBottom: 8,
                    fontStyle: "italic",
                  }}
                >
                  {sug.reason}
                </div>

                {/* Memory texts */}
                {memTexts.map((t, i) => (
                  <div
                    key={i}
                    style={{
                      fontSize: 13,
                      color: i === 0 ? "var(--text)" : "var(--muted)",
                      padding: "3px 0",
                      paddingLeft: 12,
                      borderLeft:
                        i === 0
                          ? `2px solid ${typeColors[sug.type]}`
                          : "2px solid transparent",
                    }}
                  >
                    {t}
                  </div>
                ))}

                {/* Suggested merged text */}
                {sug.type === "merge" &&
                  sug.suggestedMemory &&
                  sug.suggestedMemory.content !== memTexts[0] && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: "8px 10px",
                        background: "var(--surface)",
                        borderRadius: 6,
                        fontSize: 12,
                        border: "1px dashed var(--accent)",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          textTransform: "uppercase",
                          color: "var(--accent)",
                          marginRight: 8,
                        }}
                      >
                        ← Merged
                      </span>
                      {sug.suggestedMemory.content}
                    </div>
                  )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Duplicate cleanup groups ── */}
      {cleanupGroups && cleanupGroups.length > 0 && (
        <div
          style={{
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            padding: 16,
            marginBottom: 20,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <strong style={{ color: "var(--text)", fontSize: 14 }}>
              Found {cleanupGroups.length} duplicate group
              {cleanupGroups.length > 1 ? "s" : ""}
            </strong>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn secondary sm" onClick={mergeAllDuplicates}>
                Merge all
              </button>
              <button
                className="btn secondary sm"
                onClick={() => setCleanupGroups(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
          {cleanupGroups.map((group, gi) => (
            <div
              key={gi}
              style={{
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: 12,
                marginBottom: 8,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  marginBottom: 8,
                }}
              >
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontSize: 11,
                      color: "var(--muted)",
                      textTransform: "uppercase",
                      letterSpacing: 0.5,
                      marginBottom: 4,
                    }}
                  >
                    Duplicate group
                  </div>
                  {group.members.map((m, mi) => (
                    <div
                      key={mi}
                      style={{
                        fontSize: 13,
                        color: mi === 0 ? "var(--text)" : "var(--muted)",
                        padding: "4px 0",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          textTransform: "uppercase",
                          padding: "1px 5px",
                          borderRadius: 4,
                          background:
                            m.kind === "temporary"
                              ? "rgba(245, 158, 11, 0.15)"
                              : "rgba(88, 166, 255, 0.12)",
                          color:
                            m.kind === "temporary"
                              ? "#d97706"
                              : "var(--accent)",
                        }}
                      >
                        {m.kind === "temporary" ? "Temp" : "Fund"}
                      </span>
                      {m.content}
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button
                    className="btn sm"
                    onClick={() => mergeDuplicates(gi)}
                    title="Keep the first (bold) item and archive the rest"
                  >
                    Merge
                  </button>
                  <button
                    className="btn secondary sm"
                    onClick={() => archiveDuplicates(gi)}
                    title="Archive all items in this group"
                  >
                    Archive all
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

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
