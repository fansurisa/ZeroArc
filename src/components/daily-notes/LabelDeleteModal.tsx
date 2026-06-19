"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Trash2, AlertTriangle, Info } from "lucide-react";
import {
  type DailyNoteLabel,
  datesWithNotesForLabel,
  migrateLabelNotes,
  deleteLabel,
} from "@/lib/daily-notes";

type Props = {
  label: DailyNoteLabel;
  labels: DailyNoteLabel[];
  onClose: () => void;
  onDeleted: (deletedId: string) => void;
};

type Mode = "move" | "delete";

export default function LabelDeleteModal({
  label,
  labels,
  onClose,
  onDeleted,
}: Props) {
  // Look up affected dates on open (now an async disk scan). null = still loading.
  const [affectedDates, setAffectedDates] = useState<string[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void datesWithNotesForLabel(label.id).then((d) => {
      if (!cancelled) setAffectedDates(d);
    });
    return () => {
      cancelled = true;
    };
  }, [label.id]);
  const loading = affectedDates === null;
  const affectedCount = affectedDates?.length ?? 0;
  const hasNotes = affectedCount > 0;

  const targets = labels.filter((l) => l.id !== label.id);
  // Safe default: move notes to another label.
  const [mode, setMode] = useState<Mode>("move");
  const [targetId, setTargetId] = useState<string>(targets[0]?.id ?? "");
  const [confirmText, setConfirmText] = useState("");
  const confirmRef = useRef<HTMLInputElement>(null);

  // Move focus into the modal + close on Escape.
  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const nameMatches = confirmText === label.name; // case-sensitive, exact
  const targetValid =
    !hasNotes ||
    mode === "delete" ||
    (mode === "move" &&
      !!targetId &&
      targetId !== label.id &&
      labels.some((l) => l.id === targetId));
  const [busy, setBusy] = useState(false);
  const canConfirm = nameMatches && targetValid && !loading && !busy;

  async function confirm() {
    if (!canConfirm) return;
    setBusy(true);
    if (hasNotes && mode === "move") await migrateLabelNotes(label.id, targetId);
    if (await deleteLabel(label.id)) onDeleted(label.id);
    setBusy(false);
    onClose();
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal ldm"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Delete label ${label.name}`}
      >
        <div className="ldm-head">
          <div className="ldm-head-titles">
            <span className="ldm-eyebrow">
              <AlertTriangle size={14} /> Delete label
            </span>
            <span className="ldm-name">{label.name}</span>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="ldm-body">
          {loading ? (
            <div className="ldm-alert info">
              <Info size={16} />
              <p>Checking for notes under this label…</p>
            </div>
          ) : hasNotes ? (
            <div className="ldm-alert danger">
              <AlertTriangle size={16} />
              <p>
                This label contains notes on{" "}
                <strong>
                  {affectedCount} {affectedCount === 1 ? "day" : "days"}
                </strong>
                . Deleting it affects every Daily Note — choose what happens to
                those notes below.
              </p>
            </div>
          ) : (
            <div className="ldm-alert info">
              <Info size={16} />
              <p>This label has no notes. You can safely delete it.</p>
            </div>
          )}

          {hasNotes && (
            <div className="ldm-options" role="radiogroup">
              <label className={`ldm-opt${mode === "move" ? " active" : ""}`}>
                <input
                  type="radio"
                  className="ldm-radio"
                  name="ldm-mode"
                  checked={mode === "move"}
                  onChange={() => setMode("move")}
                />
                <span className="ldm-opt-main">
                  <span className="ldm-opt-title">Move notes to another label</span>
                  <span className="ldm-opt-sub">
                    Notes will be appended to the same date under the selected
                    label.
                  </span>
                  {mode === "move" && (
                    <span className="ldm-move">
                      <span className="ldm-move-label">Move notes to:</span>
                      <select
                        className="ldm-select"
                        value={targetId}
                        onChange={(e) => setTargetId(e.target.value)}
                        aria-label="Target label"
                      >
                        {targets.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </span>
                  )}
                </span>
              </label>

              <label
                className={`ldm-opt ldm-opt-danger${
                  mode === "delete" ? " active" : ""
                }`}
              >
                <input
                  type="radio"
                  className="ldm-radio"
                  name="ldm-mode"
                  checked={mode === "delete"}
                  onChange={() => setMode("delete")}
                />
                <span className="ldm-opt-main">
                  <span className="ldm-opt-title danger">
                    Delete notes permanently
                  </span>
                  <span className="ldm-opt-sub">
                    All notes under this label will be removed and cannot be
                    undone.
                  </span>
                </span>
              </label>
            </div>
          )}

          <div className="ldm-confirm">
            <label className="ldm-confirm-label" htmlFor="ldm-confirm-input">
              Type <code>{label.name}</code> to confirm
            </label>
            <input
              id="ldm-confirm-input"
              ref={confirmRef}
              className="input ldm-confirm-input"
              value={confirmText}
              spellCheck={false}
              autoComplete="off"
              placeholder={label.name}
              onChange={(e) => setConfirmText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && confirm()}
            />
          </div>
        </div>

        <div className="ldm-foot">
          <button className="btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn danger" onClick={confirm} disabled={!canConfirm}>
            <Trash2 size={15} /> Delete label
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
