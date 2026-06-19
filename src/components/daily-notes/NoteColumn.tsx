"use client";

import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
} from "react";
import { createPortal } from "react-dom";
import {
  Plus,
  CalendarDays,
  Check,
  RotateCcw,
  X,
  Lightbulb,
  Clock,
  Minus,
  CalendarPlus,
  ZoomIn,
  ZoomOut,
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  ChevronUp,
  ChevronDown,
  Search,
  Pencil,
  Trash2,
  Bookmark,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { formatDisplay, getDateKey, isToday } from "@/lib/dates";
import {
  loadNote,
  saveNote,
  getDayNote,
  flushPendingSaves,
  uploadAttachment,
  attachmentUrl,
} from "@/lib/daily-notes";
import { caretViewportPos } from "@/lib/caret";
import { CalendarEvent } from "@/lib/calendar";
import { useEventsForDate } from "@/lib/useEvents";
import EventPill from "@/components/calendar/EventPill";
import EventModal from "@/components/calendar/EventModal";
import DayEventsModal from "@/components/calendar/DayEventsModal";

// ── Types ─────────────────────────────────────────────────────────────────────
type Props = { date: Date; isFocused: boolean };
type Action = "rephrase" | "clean" | "shorten";
type Phase = "idle" | "loading" | "preview";

const ACTIONS: { key: Action; label: string }[] = [
  { key: "rephrase", label: "Rephrase" },
  { key: "clean", label: "Clean up" },
  { key: "shorten", label: "Shorten" },
];

type DiffPart = { type: "keep" | "remove" | "add"; text: string };

type SlashKey = "idea" | "time" | "divider" | "event";
const SLASH_ITEMS: {
  key: SlashKey;
  label: string;
  desc: string;
  icon: typeof Clock;
  alias: string;
}[] = [
  {
    key: "idea",
    label: "Generate idea",
    desc: "Brainstorm with AI",
    icon: Lightbulb,
    alias: "gi",
  },
  {
    key: "time",
    label: "Time now",
    desc: "Insert hh:mm:ss",
    icon: Clock,
    alias: "tn",
  },
  {
    key: "divider",
    label: "Divider",
    desc: "Insert horizontal rule",
    icon: Minus,
    alias: "hr",
  },
  {
    key: "event",
    label: "Add event",
    desc: "Create a calendar event",
    icon: CalendarPlus,
    alias: "ae",
  },
];

type SlashMenu = {
  x: number;
  y: number;
  query: string;
  tokenStart: number;
  tokenEnd: number;
};
type IdeaBox = { x: number; y: number; blockId: string; insertPos: number };
type IdeaLen = "short" | "medium" | "long";
type IdeaPhase = "input" | "loading" | "result";

// ── Block model ───────────────────────────────────────────────────────────────
type TextBlock = { id: string; type: "text"; content: string };
type DividerBlock = { id: string; type: "divider" };
type ImageBlock = { id: string; type: "image"; src: string };
type NoteBlock = TextBlock | DividerBlock | ImageBlock;

type ImageModal = {
  src: string;
  zoom: number;
  rotate: number;
  flipH: boolean;
  flipV: boolean;
  panX: number;
  panY: number;
};

let _uid = 0;
function uid() {
  return `b${++_uid}_${Math.random().toString(36).slice(2, 7)}`;
}

// Obsidian image embed on its own line: ![[attachments/<file>]] (or ![[<file>]]).
const IMG_MARKER = /^!\[\[([^\]]+)\]\]$/;

function parseBlocks(raw: string): NoteBlock[] {
  const text = raw.replace(/^─{3,}$/gm, "---");
  const blocks: NoteBlock[] = [];
  let buf: string[] = [];
  for (const line of text.split("\n")) {
    if (line === "---") {
      blocks.push({ id: uid(), type: "text", content: buf.join("\n") });
      blocks.push({ id: uid(), type: "divider" });
      buf = [];
    } else {
      const imgMatch = line.match(IMG_MARKER);
      if (imgMatch) {
        // Resolve to the bare file name: ![[attachments/foo.png]] → foo.png.
        // The block id IS the attachment file name, so it round-trips back to
        // the same wikilink on serialize and renders via the attachment route.
        const name = imgMatch[1].split("/").pop() || imgMatch[1];
        blocks.push({ id: uid(), type: "text", content: buf.join("\n") });
        blocks.push({ id: name, type: "image", src: attachmentUrl(name) });
        buf = [];
      } else {
        buf.push(line);
      }
    }
  }
  blocks.push({ id: uid(), type: "text", content: buf.join("\n") });
  return blocks;
}

function serializeBlocks(blocks: NoteBlock[]): string {
  // Skip transient empty blocks sandwiched between non-text blocks —
  // they were auto-inserted for cursor navigation and shouldn't persist
  // as visible blank lines.
  return blocks
    .filter((b, i) => {
      if (b.type !== "text" || (b as TextBlock).content !== "") return true;
      const prevNonText = i > 0 && blocks[i - 1].type !== "text";
      const nextNonText =
        i < blocks.length - 1 && blocks[i + 1].type !== "text";
      return !(prevNonText && nextNonText);
    })
    .map((b) => {
      if (b.type === "divider") return "---";
      if (b.type === "image") return `![[${b.id}]]`;
      return (b as TextBlock).content;
    })
    .join("\n");
}

// Ensure no two non-text blocks are adjacent and the first block is always
// a text block. This guarantees cursor navigation (ArrowUp) always has a
// valid editable paragraph to land in.
function normalizeBlocks(blocks: NoteBlock[]): NoteBlock[] | null {
  const result: NoteBlock[] = [];
  let changed = false;

  // Prepend an empty text block when the first block is non-text (e.g. a
  // divider inserted via /hr at the very top of the document).
  if (blocks.length > 0 && blocks[0].type !== "text") {
    result.push({ id: uid(), type: "text", content: "" });
    changed = true;
  }

  for (let i = 0; i < blocks.length; i++) {
    result.push(blocks[i]);
    if (
      i < blocks.length - 1 &&
      blocks[i].type !== "text" &&
      blocks[i + 1].type !== "text"
    ) {
      result.push({ id: uid(), type: "text", content: "" });
      changed = true;
    }
  }
  return changed ? result : null;
}

// ── Small utils ───────────────────────────────────────────────────────────────
function nowTime(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function detectSlash(ta: HTMLTextAreaElement) {
  const pos = ta.selectionStart ?? 0;
  if (pos !== (ta.selectionEnd ?? 0)) return null;
  const before = ta.value.slice(0, pos);
  const m = before.match(/(?:^|\s)(\/[^\s]*)$/);
  if (!m) return null;
  const token = m[1];
  return {
    query: token.slice(1),
    tokenStart: pos - token.length,
    tokenEnd: pos,
  };
}

function autoResize(ta: HTMLTextAreaElement) {
  // Transient gap blocks stay collapsed until focused
  if (ta.dataset.transientGap === "true") return;
  ta.style.height = "auto";
  ta.style.height = ta.scrollHeight + "px";
}

function wordDiff(orig: string, next: string): DiffPart[] {
  const a = orig.split(" ").filter(Boolean);
  const b = next.split(" ").filter(Boolean);
  const m = a.length,
    n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1] + 1
          : Math.max(dp[i - 1][j], dp[i][j - 1]);
  const parts: DiffPart[] = [];
  let i = m,
    j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      parts.unshift({ type: "keep", text: a[i - 1] });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      parts.unshift({ type: "add", text: b[j - 1] });
      j--;
    } else {
      parts.unshift({ type: "remove", text: a[i - 1] });
      i--;
    }
  }
  return parts;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function NoteColumn({ date, isFocused }: Props) {
  const dateKey = getDateKey(date);

  // Block state — drives the editor structure
  const [blocks, setBlocks] = useState<NoteBlock[]>(() => parseBlocks(""));
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  // Map of blockId → <textarea> DOM node (populated by ref callbacks)
  const taRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  // The textarea currently (or last) focused — used for transform + slash ops
  const focusTaRef = useRef<HTMLTextAreaElement | null>(null);
  // After a structural change (insert/delete divider), focus this block+pos next render
  const focusAfter = useRef<{ id: string; pos: number } | null>(null);
  // Track which textarea the pointer-press started in (for selection tooltip)
  const pointerDownTa = useRef<HTMLTextAreaElement | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const slashRef = useRef<HTMLDivElement>(null);
  const ideaRef = useRef<HTMLDivElement>(null);
  const ideaPromptRef = useRef<HTMLTextAreaElement>(null);

  const events = useEventsForDate(dateKey);
  const [openEvent, setOpenEvent] = useState<CalendarEvent | null>(null);
  const [dayOpen, setDayOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  // ── Transform tooltip state ──────────────────────────────────────────────
  const [tooltip, setTooltip] = useState<{ x: number; y: number } | null>(null);
  const [selRange, setSelRange] = useState<[number, number] | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [activeAction, setActiveAction] = useState<Action | null>(null);
  const [diffParts, setDiffParts] = useState<DiffPart[]>([]);
  const [pendingResult, setPendingResult] = useState("");
  const [rememberPhase, setRememberPhase] = useState<"idle" | "loading">(
    "idle",
  );
  const [rememberToast, setRememberToast] = useState<{
    message: string;
    kind: "success" | "error";
    badge?: string;
  } | null>(null);

  // ── Slash state ──────────────────────────────────────────────────────────
  const [slashMenu, setSlashMenu] = useState<SlashMenu | null>(null);
  const [slashIdx, setSlashIdx] = useState(0);
  const [ideaBox, setIdeaBox] = useState<IdeaBox | null>(null);
  const [ideaLen, setIdeaLen] = useState<IdeaLen>("medium");
  const [variative, setVariative] = useState(40);
  const [ideaPhase, setIdeaPhase] = useState<IdeaPhase>("input");
  const [ideaResult, setIdeaResult] = useState("");

  // ── Image modal state ────────────────────────────────────────────────────
  // Structural undo: snapshots taken before insert/delete block ops
  const historyRef = useRef<NoteBlock[][]>([]);
  const redoRef = useRef<NoteBlock[][]>([]);
  const MAX_HIST = 40;

  // Track whether text was typed since the last block operation, so Ctrl+Z
  // can decide whether to undo a block change or native text input.
  const blockOpEpoch = useRef(0);
  const textChangedSinceBOp = useRef(false);

  function pushHistory(snapshot: NoteBlock[]) {
    historyRef.current = [
      ...historyRef.current.slice(-(MAX_HIST - 1)),
      snapshot,
    ];
    redoRef.current = []; // new action clears redo
    blockOpEpoch.current++;
    textChangedSinceBOp.current = false;
  }

  const imgModalRef = useRef<HTMLDivElement>(null);
  const imgDragRef = useRef<{ x: number; y: number } | null>(null);
  const [imgDragging, setImgDragging] = useState(false);
  const [imageModal, setImageModal] = useState<ImageModal | null>(null);

  // ── Transient HR gaps ──────────────────────────────────────────────────
  // Blocks sandwiched between two non-text blocks that are empty —
  // render collapsed unless focused, so stacked HRs stay visually compact.
  const transientGapIds = useRef<Set<string>>(new Set());

  // ── Select-all mode ────────────────────────────────────────────────────
  // Ctrl+A selects all blocks (text + dividers + images) as a unit.
  // While active, typing/backspace/delete replaces the entire note.
  const [selectAll, setSelectAll] = useState(false);
  const selectAllRef = useRef(false);
  selectAllRef.current = selectAll;

  // ── Auto-scroll button state ─────────────────────────────────────────────
  // Tracks whether the editor overflows and whether we're scrolled to bottom,
  // so the floating button can flip between "scroll to bottom" / "to top".
  const [scrollState, setScrollState] = useState({
    scrollable: false,
    atBottom: false,
  });

  const updateScrollState = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const scrollable = el.scrollHeight - el.clientHeight > 8;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 8;
    setScrollState((prev) =>
      prev.scrollable === scrollable && prev.atBottom === atBottom
        ? prev
        : { scrollable, atBottom },
    );
  }, []);

  function scrollEditor() {
    const el = editorRef.current;
    if (!el) return;
    el.scrollTo({
      top: scrollState.atBottom ? 0 : el.scrollHeight,
      behavior: "smooth",
    });
  }

  const slashItems = slashMenu
    ? SLASH_ITEMS.filter((it) => {
        const q = slashMenu.query.toLowerCase();
        return (
          !q ||
          it.alias.startsWith(q) ||
          it.key.includes(q) ||
          it.label.toLowerCase().includes(q)
        );
      })
    : [];

  // ── Block helpers ────────────────────────────────────────────────────────
  function saveBlocks(next: NoteBlock[]) {
    saveNote(dateKey, serializeBlocks(next));
  }

  function updateTextContent(blockId: string, content: string) {
    setBlocks((prev) => {
      const next = prev.map((b) =>
        b.id === blockId && b.type === "text" ? { ...b, content } : b,
      );
      saveBlocks(next);
      return next;
    });
  }

  // Split the focused text block at the caret and insert a divider in-between.
  function insertDividerAt(blockId: string, caretPos: number) {
    const afterId = uid();
    focusAfter.current = { id: afterId, pos: 0 };
    setBlocks((prev) => {
      pushHistory(prev);
      const idx = prev.findIndex((b) => b.id === blockId);
      if (idx === -1) return prev;
      const block = prev[idx] as TextBlock;
      const before = block.content.slice(0, caretPos);
      const after = block.content.slice(caretPos);
      const next: NoteBlock[] = [
        ...prev.slice(0, idx),
        { id: block.id, type: "text", content: before },
        { id: uid(), type: "divider" },
        { id: afterId, type: "text", content: after },
        ...prev.slice(idx + 1),
      ];
      saveBlocks(next);
      return next;
    });
  }

  // Delete a divider block and merge the surrounding text blocks.
  function deleteDivider(divId: string) {
    setBlocks((prev) => {
      pushHistory(prev);
      const idx = prev.findIndex((b) => b.id === divId);
      if (idx === -1 || prev[idx].type !== "divider") return prev;
      const prevText =
        idx > 0 && prev[idx - 1].type === "text"
          ? (prev[idx - 1] as TextBlock)
          : null;
      const nextText =
        idx < prev.length - 1 && prev[idx + 1].type === "text"
          ? (prev[idx + 1] as TextBlock)
          : null;
      const mergedContent =
        (prevText?.content ?? "") + (nextText?.content ?? "");
      const mergedId = prevText?.id ?? nextText?.id ?? uid();
      const merged: TextBlock = {
        id: mergedId,
        type: "text",
        content: mergedContent,
      };
      // Always set focus target so cursor never disappears.
      focusAfter.current = {
        id: mergedId,
        pos: prevText ? prevText.content.length : 0,
      };
      const start = prevText ? idx - 1 : idx;
      const deleteCount =
        prevText && nextText ? 3 : nextText || prevText ? 2 : 1;
      const next = [
        ...prev.slice(0, start),
        merged,
        ...prev.slice(start + deleteCount),
      ];
      saveBlocks(next);
      return next;
    });
  }

  // ── Image operations ─────────────────────────────────────────────────────
  function insertImageBlock(imgId: string, src: string) {
    const ta = focusTaRef.current;
    const blockId = ta ? getBlockIdForTa(ta) : null;
    const caret = ta?.selectionStart ?? null;
    const afterId = uid();
    focusAfter.current = { id: afterId, pos: 0 };

    setBlocks((prev) => {
      pushHistory(prev);
      const imgBlock: ImageBlock = { id: imgId, type: "image", src };
      const tail: NoteBlock[] = [
        imgBlock,
        { id: afterId, type: "text", content: "" },
      ];

      if (!blockId || caret === null) {
        const next = [...prev, ...tail];
        saveBlocks(next);
        return next;
      }
      const idx = prev.findIndex((b) => b.id === blockId);
      if (idx === -1) {
        const next = [...prev, ...tail];
        saveBlocks(next);
        return next;
      }

      const block = prev[idx] as TextBlock;
      const raw = ta!.value;
      const before = raw.slice(0, caret);
      const after = raw.slice(caret);
      const next: NoteBlock[] = [
        ...prev.slice(0, idx),
        { id: block.id, type: "text", content: before },
        imgBlock,
        { id: afterId, type: "text", content: after },
        ...prev.slice(idx + 1),
      ];
      saveBlocks(next);
      return next;
    });
  }

  function deleteImageBlock(blockId: string) {
    // Don't call deleteImage() here — keep data so Ctrl+Z can restore it.
    // Orphaned images are cleaned up on date-change (below).
    setBlocks((prev) => {
      pushHistory(prev);
      const idx = prev.findIndex((b) => b.id === blockId);
      if (idx === -1) return prev;
      const prevText =
        idx > 0 && prev[idx - 1].type === "text"
          ? (prev[idx - 1] as TextBlock)
          : null;
      const nextText =
        idx < prev.length - 1 && prev[idx + 1].type === "text"
          ? (prev[idx + 1] as TextBlock)
          : null;
      if (prevText && nextText) {
        const merged: TextBlock = {
          id: prevText.id,
          type: "text",
          content: prevText.content + nextText.content,
        };
        focusAfter.current = { id: prevText.id, pos: prevText.content.length };
        const next = [
          ...prev.slice(0, idx - 1),
          merged,
          ...prev.slice(idx + 2),
        ];
        saveBlocks(next);
        return next;
      }
      // Defensive: always restore focus to the nearest text block
      const fallback = prevText ?? nextText;
      if (fallback) {
        focusAfter.current = {
          id: fallback.id,
          pos: prevText ? prevText.content.length : 0,
        };
      }
      const next = prev.filter((b) => b.id !== blockId);
      saveBlocks(next);
      return next;
    });
  }

  function handlePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (!item.type.startsWith("image/")) continue;
      e.preventDefault();
      const file = item.getAsFile();
      if (!file) break;
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const dataUrl = ev.target?.result as string;
        if (!dataUrl) return;
        // Save the image as a vault attachment file; the block id is the file
        // name so it serializes to ![[attachments/<name>]] for Obsidian.
        const res = await uploadAttachment(dateKey, dataUrl);
        if (!res) {
          alert("Failed to save image to the vault.");
          return;
        }
        insertImageBlock(res.name, res.url);
      };
      reader.readAsDataURL(file);
      break;
    }
  }

  // ── Load note on date / label change ─────────────────────────────────────
  // Notes now live as .md files on disk (attachments are kept; orphaned image
  // files are harmless and stay in the vault for Obsidian).
  useEffect(() => {
    let cancelled = false;
    historyRef.current = [];
    redoRef.current = [];
    resetTransform();
    setSlashMenu(null);
    closeIdea();
    void (async () => {
      // Persist any queued autosave before reading so we never load stale
      // content right after switching dates.
      await flushPendingSaves();
      const text = await loadNote(dateKey);
      if (!cancelled) setBlocks(parseBlocks(text));
    })();
    return () => {
      cancelled = true;
    };
  }, [dateKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Two-way sync: pick up edits made directly in Obsidian ─────────────────
  // When the window regains focus (e.g. after editing the file in Obsidian),
  // re-read the day file. Only reload if the editor isn't being edited here and
  // the on-disk content actually differs, so our own autosaves don't clobber
  // the cursor / undo history.
  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      if (editorRef.current?.contains(document.activeElement)) return;
      const { content } = await getDayNote(dateKey);
      if (cancelled) return;
      const disk = content.trim();
      const current = serializeBlocks(blocksRef.current).trim();
      if (disk !== current) {
        historyRef.current = [];
        redoRef.current = [];
        setBlocks(parseBlocks(disk));
      }
    }
    function onFocus() {
      void refresh();
    }
    function onVisible() {
      if (document.visibilityState === "visible") void refresh();
    }
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [dateKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Structural Ctrl+Z (block-level undo) ─────────────────────────────────
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;

      // Ctrl+A: select all blocks in the editor (scope to our editor only)
      if ((e.key === "a" || e.key === "A") && !e.shiftKey) {
        if (!editorRef.current?.contains(document.activeElement)) return;
        e.preventDefault();
        e.stopPropagation();
        setSelectAll(true);
        return;
      }

      // Redo: Ctrl+Y or Ctrl+Shift+Z
      if (
        e.key === "y" ||
        e.key === "Y" ||
        ((e.key === "z" || e.key === "Z") && e.shiftKey)
      ) {
        const snap = redoRef.current.at(-1);
        if (!snap) return;
        e.preventDefault();
        historyRef.current = [...historyRef.current, blocksRef.current];
        redoRef.current = redoRef.current.slice(0, -1);
        setBlocks(snap);
        saveNote(dateKey, serializeBlocks(snap));
        blockOpEpoch.current++;
        textChangedSinceBOp.current = false;
        // Restore focus to the first text block so the caret is visible.
        const redoFirstText = snap.find((b) => b.type === "text");
        if (redoFirstText)
          focusAfter.current = { id: redoFirstText.id, pos: 0 };
        requestAnimationFrame(() => {
          for (const block of snap) {
            if (block.type !== "text") continue;
            const ta = taRefs.current.get(block.id);
            if (ta) {
              ta.value = (block as TextBlock).content;
              autoResize(ta);
            }
          }
        });
        return;
      }

      // Undo: Ctrl+Z (no shift)
      if (e.key !== "z" && e.key !== "Z") return;
      if (e.shiftKey) return;
      // When inside a textarea, only intercept for block-level undo if
      // no text was typed since the last block operation.
      if (document.activeElement?.tagName === "TEXTAREA") {
        if (textChangedSinceBOp.current) return;
        if (historyRef.current.length === 0) return;
      }
      const snap = historyRef.current.at(-1);
      if (!snap) return;
      e.preventDefault();
      // Push current state to redo before undoing
      redoRef.current = [...redoRef.current, blocksRef.current];
      historyRef.current = historyRef.current.slice(0, -1);
      setBlocks(snap);
      saveNote(dateKey, serializeBlocks(snap));
      blockOpEpoch.current++;
      textChangedSinceBOp.current = false;
      // Restore focus to the first text block so the caret is visible.
      const undoFirstText = snap.find((b) => b.type === "text");
      if (undoFirstText) focusAfter.current = { id: undoFirstText.id, pos: 0 };
      // Sync uncontrolled textarea DOM values after restore
      requestAnimationFrame(() => {
        for (const block of snap) {
          if (block.type !== "text") continue;
          const ta = taRefs.current.get(block.id);
          if (ta) {
            ta.value = (block as TextBlock).content;
            autoResize(ta);
          }
        }
      });
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [dateKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Select-all keyboard interception (capture phase) ────────────────────
  // When selectAll is active, intercept Backspace/Delete/typing to replace
  // the entire note content, and Ctrl+C to copy the serialized blocks.
  useEffect(() => {
    if (!selectAll) return;

    function onKeyDown(e: KeyboardEvent) {
      // Escape: exit select-all
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setSelectAll(false);
        return;
      }

      // Ctrl+C: copy serialized blocks to clipboard
      if ((e.ctrlKey || e.metaKey) && (e.key === "c" || e.key === "C")) {
        e.preventDefault();
        e.stopPropagation();
        const text = serializeBlocks(blocksRef.current);
        navigator.clipboard.writeText(text).catch(() => {});
        return;
      }

      // Backspace / Delete: clear all content
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        e.stopPropagation();
        pushHistory(blocksRef.current);
        const emptyBlock = { id: uid(), type: "text" as const, content: "" };
        setBlocks([emptyBlock]);
        saveBlocks([emptyBlock]);
        setSelectAll(false);
        focusAfter.current = { id: emptyBlock.id, pos: 0 };
        return;
      }

      // Printable characters: replace all content with typed character
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        pushHistory(blocksRef.current);
        const newBlock = { id: uid(), type: "text" as const, content: e.key };
        setBlocks([newBlock]);
        saveBlocks([newBlock]);
        setSelectAll(false);
        focusAfter.current = { id: newBlock.id, pos: 1 };
        return;
      }

      // Navigation keys: exit select-all (let event pass through normally)
      if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "Home" ||
        e.key === "End" ||
        e.key === "PageUp" ||
        e.key === "PageDown"
      ) {
        setSelectAll(false);
        return;
      }
    }

    // Capture phase so we beat the per-textarea React handlers.
    document.addEventListener("keydown", onKeyDown, true);

    // Click anywhere inside the editor exits select-all mode.
    function onMouseDown(e: MouseEvent) {
      if (editorRef.current?.contains(e.target as Node)) {
        setSelectAll(false);
      }
    }
    document.addEventListener("mousedown", onMouseDown, true);

    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("mousedown", onMouseDown, true);
    };
  }, [selectAll]);

  // After a structural block change (focusAfter set): sync DOM values then focus.
  // Regular typing doesn't set focusAfter, so the native undo stack is preserved.
  useEffect(() => {
    const target = focusAfter.current;
    if (!target) return;
    focusAfter.current = null;
    // Sync all textarea DOM values from state (uncontrolled textareas don't
    // react to defaultValue changes after first mount).
    for (const block of blocks) {
      if (block.type !== "text") continue;
      const ta = taRefs.current.get(block.id);
      if (ta) {
        ta.value = (block as TextBlock).content;
        autoResize(ta);
      }
    }
    requestAnimationFrame(() => {
      const ta = taRefs.current.get(target.id);
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(target.pos, target.pos);
    });
  }, [blocks]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-resize all textareas whenever block structure changes
  useEffect(() => {
    requestAnimationFrame(() => {
      for (const ta of taRefs.current.values()) autoResize(ta);
      updateScrollState();
    });
  }, [blocks]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the auto-scroll button in sync with the editor's overflow on resize
  useEffect(() => {
    updateScrollState();
    window.addEventListener("resize", updateScrollState);
    return () => window.removeEventListener("resize", updateScrollState);
  }, [updateScrollState]);

  // Normalize: ensure no two non-text blocks are adjacent after any change
  useEffect(() => {
    setBlocks((prev) => {
      const normalized = normalizeBlocks(prev);
      if (normalized) {
        saveBlocks(normalized);
        return normalized;
      }
      return prev;
    });
  }, [blocks]);

  // Focus first textarea when column becomes focused
  useEffect(() => {
    if (!isFocused) return;
    const first = blocks.find((b) => b.type === "text");
    if (first) {
      const ta = taRefs.current.get(first.id);
      ta?.focus();
    }
  }, [isFocused]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Transform helpers ────────────────────────────────────────────────────
  function resetTransform() {
    abortRef.current?.abort();
    abortRef.current = null;
    setTooltip(null);
    setSelRange(null);
    setPhase("idle");
    setActiveAction(null);
    setDiffParts([]);
    setPendingResult("");
    setRememberPhase("idle");
  }

  // Insert text at [start,end) in the focused textarea (native undo history).
  function replaceRange(start: number, end: number, text: string) {
    const ta = focusTaRef.current;
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(start, end);
    document.execCommand("insertText", false, text);
  }

  // ── Pointer handling for selection tooltip ───────────────────────────────
  useEffect(() => {
    function onUp(e: PointerEvent) {
      if (e.button !== 0) return;
      const started = pointerDownTa.current;
      pointerDownTa.current = null;
      if (!started) return;

      const start = started.selectionStart ?? 0;
      const end = started.selectionEnd ?? 0;
      if (end - start > 2) {
        abortRef.current?.abort();
        abortRef.current = null;
        setTooltip({ x: e.clientX, y: e.clientY });
        setSelRange([start, end]);
        setPhase("idle");
        setDiffParts([]);
        setPendingResult("");
        setActiveAction(null);
      } else {
        resetTransform();
      }
    }
    document.addEventListener("pointerup", onUp);
    return () => document.removeEventListener("pointerup", onUp);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!tooltip || phase === "loading") return;
    function onDown(e: MouseEvent) {
      if (!tooltipRef.current?.contains(e.target as Node)) resetTransform();
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [tooltip, phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-dismiss remember toast after 3 seconds
  useEffect(() => {
    if (!rememberToast) return;
    const timer = setTimeout(() => setRememberToast(null), 3000);
    return () => clearTimeout(timer);
  }, [rememberToast]);

  async function runTransform(action: Action, range?: [number, number]) {
    const ta = focusTaRef.current;
    const r = range ?? selRange;
    if (!ta || !r) return;
    const [start, end] = r;
    const original = ta.value.slice(start, end);

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setActiveAction(action);
    setPhase("loading");
    setDiffParts([]);

    try {
      const res = await fetch("/api/transform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: original, action }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        setPhase("idle");
        return;
      }
      const { result } = await res.json();
      if (!result) {
        setPhase("idle");
        return;
      }
      setDiffParts(wordDiff(original, result));
      setPendingResult(result);
      setSelRange([start, end]);
      setPhase("preview");
    } catch (err: any) {
      if (err?.name !== "AbortError") setPhase("idle");
    }
  }

  function confirmTransform() {
    const ta = focusTaRef.current;
    if (!ta || !selRange) return;
    const [start, end] = selRange;
    ta.focus();
    ta.setSelectionRange(start, end);
    document.execCommand("insertText", false, pendingResult);
    resetTransform();
  }

  async function runRemember() {
    const ta = focusTaRef.current;
    if (!ta || !selRange) return;
    const [start, end] = selRange;
    const text = ta.value.slice(start, end).trim();
    if (text.length < 3) return;

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRememberPhase("loading");

    try {
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text, source: "manual" }),
        signal: ctrl.signal,
      });
      const data = await res.json();

      if (data.ok && data.memory) {
        const badge =
          data.memory.kind === "temporary" ? "Temporary" : "Fundamental";
        setRememberToast({
          message: "Saved to memory",
          kind: "success",
          badge,
        });
        resetTransform();
      } else if (data.reason === "duplicate") {
        setRememberToast({ message: "Already in memory", kind: "error" });
        resetTransform();
      } else if (data.reason === "low-value") {
        setRememberToast({
          message: "Text too short or low-value",
          kind: "error",
        });
        resetTransform();
      } else {
        setRememberToast({
          message: "Couldn't save to memory. Try again.",
          kind: "error",
        });
        resetTransform();
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        setRememberToast({
          message: "Couldn't save to memory. Try again.",
          kind: "error",
        });
        resetTransform();
      }
    } finally {
      setRememberPhase("idle");
    }
  }

  // ── Slash helpers ────────────────────────────────────────────────────────
  function syncSlash(ta?: HTMLTextAreaElement | null) {
    const target = ta ?? focusTaRef.current;
    if (!target || ideaBox) return;
    if (ta) focusTaRef.current = ta; // keep ref in sync from event handlers
    const hit = detectSlash(target);
    if (!hit) {
      setSlashMenu((m) => (m ? null : m));
      return;
    }
    const { x, y } = caretViewportPos(target, hit.tokenStart);
    setSlashMenu((prev) => {
      if (!prev || prev.query !== hit.query) setSlashIdx(0);
      return {
        x,
        y,
        query: hit.query,
        tokenStart: hit.tokenStart,
        tokenEnd: hit.tokenEnd,
      };
    });
  }

  function getBlockIdForTa(ta: HTMLTextAreaElement): string | null {
    for (const [id, ref] of taRefs.current) {
      if (ref === ta) return id;
    }
    return null;
  }

  function chooseSlash(item: { key: SlashKey }) {
    const sm = slashMenu;
    if (!sm) return;
    setSlashMenu(null);

    const ta = focusTaRef.current;

    if (item.key === "time") {
      replaceRange(sm.tokenStart, sm.tokenEnd, nowTime());
    } else if (item.key === "divider") {
      if (!ta) return;
      const blockId = getBlockIdForTa(ta);
      if (!blockId) return;
      const afterId = uid();
      const tokenStart = sm.tokenStart;
      const tokenEnd = sm.tokenEnd;
      // Read actual DOM value — block.content in state may lag behind keystrokes.
      // Strip the /hr token and split into [before | divider | after] atomically.
      const raw = ta.value;
      // Trim accidental blank lines around the HR: trailing newlines
      // from the before-block and leading newlines from the after-block.
      const before = raw.slice(0, tokenStart).replace(/\n+$/, "");
      const after = raw.slice(tokenEnd).replace(/^\n+/, "");
      focusAfter.current = { id: afterId, pos: 0 };
      setBlocks((prev) => {
        pushHistory(prev);
        const idx = prev.findIndex((b) => b.id === blockId);
        if (idx === -1) return prev;
        const block = prev[idx] as TextBlock;
        const parts: NoteBlock[] = [];
        // Only emit a before-block if there is content above the token.
        // (normalizeBlocks handles separating adjacent non-text blocks when needed.)
        if (before.length > 0) {
          parts.push({ id: block.id, type: "text", content: before });
        }
        parts.push({ id: uid(), type: "divider" });
        parts.push({ id: afterId, type: "text", content: after });
        const next: NoteBlock[] = [
          ...prev.slice(0, idx),
          ...parts,
          ...prev.slice(idx + 1),
        ];
        saveBlocks(next);
        return next;
      });
    } else if (item.key === "event") {
      replaceRange(sm.tokenStart, sm.tokenEnd, "");
      setCreating(true);
    } else {
      // idea
      const blockId = ta ? (getBlockIdForTa(ta) ?? "") : "";
      replaceRange(sm.tokenStart, sm.tokenEnd, "");
      setIdeaPhase("input");
      setIdeaResult("");
      setIdeaBox({ x: sm.x, y: sm.y, blockId, insertPos: sm.tokenStart });
      setTimeout(() => ideaPromptRef.current?.focus(), 0);
    }
  }

  function closeIdea() {
    abortRef.current?.abort();
    abortRef.current = null;
    setIdeaBox(null);
    setIdeaPhase("input");
    setIdeaResult("");
  }

  async function generateIdea() {
    const prompt = ideaPromptRef.current?.value.trim() ?? "";
    if (!prompt) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIdeaPhase("loading");
    const temperature = 0.2 + (variative / 100) * 1.1;
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, length: ideaLen, temperature }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        setIdeaPhase("input");
        return;
      }
      const { result } = await res.json();
      if (!result) {
        setIdeaPhase("input");
        return;
      }
      setIdeaResult(result);
      setIdeaPhase("result");
    } catch (err: any) {
      if (err?.name !== "AbortError") setIdeaPhase("input");
    }
  }

  function insertIdea() {
    if (!ideaBox || !ideaResult) return;
    const ta = taRefs.current.get(ideaBox.blockId) ?? focusTaRef.current;
    if (!ta) return;
    focusTaRef.current = ta;
    ta.focus();
    ta.setSelectionRange(ideaBox.insertPos, ideaBox.insertPos);
    document.execCommand("insertText", false, ideaResult);
    closeIdea();
  }

  // ── Escape / outside-click for slash, idea, and image modal ─────────────
  useEffect(() => {
    if (!slashMenu && !ideaBox && !imageModal) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (imageModal) {
        e.preventDefault();
        setImageModal(null);
      } else if (ideaBox) {
        e.preventDefault();
        closeIdea();
      } else if (slashMenu) {
        e.preventDefault();
        setSlashMenu(null);
      }
    }
    function onDown(e: MouseEvent) {
      const t = e.target as Node;
      if (imageModal && imgModalRef.current && !imgModalRef.current.contains(t))
        setImageModal(null);
      if (slashMenu && !slashRef.current?.contains(t)) setSlashMenu(null);
      if (ideaBox && !ideaRef.current?.contains(t)) closeIdea();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [slashMenu, ideaBox, imageModal]); // eslint-disable-line react-hooks/exhaustive-deps

  // Document-level mouse tracking for image pan
  useEffect(() => {
    if (!imageModal) return;
    function onMove(e: MouseEvent) {
      if (!imgDragRef.current) return;
      const dx = e.clientX - imgDragRef.current.x;
      const dy = e.clientY - imgDragRef.current.y;
      imgDragRef.current = { x: e.clientX, y: e.clientY };
      setImageModal((m) => m && { ...m, panX: m.panX + dx, panY: m.panY + dy });
    }
    function onUp() {
      if (!imgDragRef.current) return;
      imgDragRef.current = null;
      setImgDragging(false);
    }
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
  }, [imageModal]);

  // Compute which empty text blocks should render collapsed (0px height)
  // because they exist purely for cursor navigation between/around non-text
  // blocks. They expand back to normal height when focused.
  transientGapIds.current = (() => {
    const ids = new Set<string>();
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.type !== "text" || (b as TextBlock).content !== "") continue;
      const prevNonText = i > 0 && blocks[i - 1].type !== "text";
      const nextNonText =
        i < blocks.length - 1 && blocks[i + 1].type !== "text";
      // Standard case: sandwiched between two non-text blocks.
      if (prevNonText && nextNonText) ids.add(b.id);
      // Leading case: normalizeBlocks inserted this empty block before a
      // top-of-document non-text block (e.g. HR as first content).
      if (i === 0 && blocks.length > 1 && nextNonText) ids.add(b.id);
    }
    return ids;
  })();

  // ── Per-block textarea handlers ───────────────────────────────────────────
  function makeTextareaProps(blockId: string) {
    const isTransientGap = transientGapIds.current.has(blockId);
    return {
      ref: (el: HTMLTextAreaElement | null) => {
        if (el) {
          taRefs.current.set(blockId, el);
          // Collapse transient gap on mount
          if (isTransientGap && el.value === "") {
            el.dataset.transientGap = "true";
            el.style.height = "0px";
          }
        } else {
          taRefs.current.delete(blockId);
        }
      },
      className: `note-block-ta${isTransientGap ? " transient-gap" : ""}`,
      onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        // Once user types in a transient gap, it becomes permanent
        if (isTransientGap && e.target.value !== "") {
          delete e.target.dataset.transientGap;
        }
        // Track that text was edited since the last block op (for undo routing)
        textChangedSinceBOp.current = true;
        autoResize(e.target);
        updateTextContent(blockId, e.target.value);
        syncSlash(e.target);
      },
      onFocus: (e: React.FocusEvent<HTMLTextAreaElement>) => {
        focusTaRef.current = e.target;
        // Expand transient gap when focused
        if (e.target.dataset.transientGap === "true") {
          delete e.target.dataset.transientGap;
          autoResize(e.target);
        }
      },
      onBlur: (e: React.FocusEvent<HTMLTextAreaElement>) => {
        // Re-collapse transient gap if it's still empty
        if (isTransientGap && e.target.value === "") {
          e.target.dataset.transientGap = "true";
          e.target.style.height = "0px";
        }
      },
      onPointerDown: (e: React.PointerEvent<HTMLTextAreaElement>) => {
        if (e.button === 0) pointerDownTa.current = e.currentTarget;
      },
      onKeyUp: (e: React.KeyboardEvent<HTMLTextAreaElement>) =>
        syncSlash(e.currentTarget),
      onClick: (e: React.MouseEvent<HTMLTextAreaElement>) =>
        syncSlash(e.currentTarget),
      onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        // Slash-menu navigation
        if (slashMenu && slashItems.length) {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setSlashIdx((i) => (i + 1) % slashItems.length);
            return;
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setSlashIdx((i) => (i - 1 + slashItems.length) % slashItems.length);
            return;
          }
          if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            chooseSlash(slashItems[Math.min(slashIdx, slashItems.length - 1)]);
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            setSlashMenu(null);
            return;
          }
        }
        // ── Cross-block arrow navigation ───────────────────────────────
        const moveToBlock = (dir: "prev" | "next", pos: "start" | "end") => {
          const blks = blocksRef.current;
          const idx = blks.findIndex((b) => b.id === blockId);
          if (idx === -1) return;
          const step = dir === "prev" ? -1 : 1;
          for (let i = idx + step; i >= 0 && i < blks.length; i += step) {
            if (blks[i].type === "text") {
              const target = taRefs.current.get(blks[i].id);
              if (target) {
                e.preventDefault();
                target.focus();
                const p = pos === "end" ? target.value.length : 0;
                target.setSelectionRange(p, p);
              }
              return;
            }
          }
        };

        if (e.key === "ArrowUp") {
          if (slashMenu && slashItems.length) return; // handled above
          const ta = e.currentTarget;
          const beforeCaret = ta.value.slice(0, ta.selectionStart ?? 0);
          if (!beforeCaret.includes("\n")) {
            moveToBlock("prev", "end");
            return;
          }
        }
        if (e.key === "ArrowDown") {
          if (slashMenu && slashItems.length) return; // handled above
          const ta = e.currentTarget;
          const afterCaret = ta.value.slice(ta.selectionEnd ?? 0);
          if (!afterCaret.includes("\n")) {
            moveToBlock("next", "start");
            return;
          }
        }
        if (e.key === "ArrowLeft") {
          const ta = e.currentTarget;
          if (ta.selectionStart === 0 && ta.selectionEnd === 0)
            moveToBlock("prev", "end");
        }
        if (e.key === "ArrowRight") {
          const ta = e.currentTarget;
          if (
            ta.selectionStart === ta.value.length &&
            ta.selectionEnd === ta.value.length
          )
            moveToBlock("next", "start");
        }

        // Backspace at caret pos 0 with no selection: delete the preceding divider
        if (e.key === "Backspace") {
          const ta = e.currentTarget;
          if (ta.selectionStart === 0 && ta.selectionEnd === 0) {
            setBlocks((prev) => {
              const idx = prev.findIndex((b) => b.id === blockId);
              if (idx > 0 && prev[idx - 1].type === "divider") {
                e.preventDefault();
                const divId = prev[idx - 1].id;
                // Defer to avoid mutating state inside setState
                setTimeout(() => deleteDivider(divId), 0);
              }
              return prev; // no change here; deleteDivider handles it
            });
          }
        }

        // Delete at caret end with no selection: delete the following divider
        if (e.key === "Delete") {
          const ta = e.currentTarget;
          if (
            ta.selectionStart === ta.value.length &&
            ta.selectionEnd === ta.value.length
          ) {
            setBlocks((prev) => {
              const idx = prev.findIndex((b) => b.id === blockId);
              if (
                idx >= 0 &&
                idx < prev.length - 1 &&
                prev[idx + 1].type === "divider"
              ) {
                e.preventDefault();
                const divId = prev[idx + 1].id;
                setTimeout(() => deleteDivider(divId), 0);
              }
              return prev;
            });
          }
        }
      },
    };
  }

  const today = isToday(date);

  return (
    <div className={`note-column${isFocused ? " focused" : ""}`}>
      <div className="note-col-header">
        <span className="note-col-date">{formatDisplay(date)}</span>
        <div className="note-col-header-right">
          {today && <span className="note-col-badge">Today</span>}
          {events.length === 1 && (
            <div className="note-col-summary">
              <EventPill event={events[0]} onClick={setOpenEvent} />
            </div>
          )}
          {events.length > 1 && (
            <button
              className="event-count-pill"
              onClick={() => setDayOpen(true)}
              title={`${events.length} events`}
            >
              <CalendarDays size={12} />
              {events.length} events
            </button>
          )}
          <button
            className="note-col-add"
            onClick={() => setCreating(true)}
            title="Add event"
            aria-label="Add event"
          >
            <Plus size={15} />
          </button>
        </div>
      </div>

      {/* ── Block editor ── */}
      <div
        ref={editorRef}
        className={`note-block-editor${selectAll ? " select-all-active" : ""}`}
        onPaste={handlePaste}
        onScroll={updateScrollState}
        onMouseDown={(e) => {
          // Click anywhere in the editor's empty area → focus the last text
          // block and drop the caret at its end. Clicks on a block (textarea,
          // image, divider) pass through untouched.
          if (e.target !== editorRef.current) return;
          e.preventDefault();
          const texts = blocksRef.current.filter((b) => b.type === "text");
          const last = texts[texts.length - 1];
          if (!last) return;
          const ta = taRefs.current.get(last.id);
          if (!ta) return;
          ta.focus();
          const len = ta.value.length;
          ta.setSelectionRange(len, len);
        }}
      >
        {blocks.map((block, i) => {
          if (block.type === "divider") {
            // Compact when adjacent to a transient gap (empty block between HRs)
            const prevIsGap =
              i > 0 && transientGapIds.current.has(blocks[i - 1].id);
            const nextIsGap =
              i < blocks.length - 1 &&
              transientGapIds.current.has(blocks[i + 1].id);
            const isCompact = prevIsGap || nextIsGap;
            return (
              <div
                key={block.id}
                className={`note-divider-block${isCompact ? " compact" : ""}`}
                title="Click × to delete"
              >
                <hr className="note-divider-line" />
                <button
                  className="note-divider-del"
                  onClick={() => deleteDivider(block.id)}
                  aria-label="Delete divider"
                >
                  <X size={10} />
                </button>
              </div>
            );
          }
          if (block.type === "image") {
            return (
              <div key={block.id} className="note-image-block">
                <img
                  src={(block as ImageBlock).src}
                  className="note-image-thumb"
                  onClick={() =>
                    setImageModal({
                      src: (block as ImageBlock).src,
                      zoom: 1,
                      rotate: 0,
                      flipH: false,
                      flipV: false,
                      panX: 0,
                      panY: 0,
                    })
                  }
                  draggable={false}
                  alt=""
                />
                <button
                  className="note-image-del"
                  onClick={() => deleteImageBlock(block.id)}
                  aria-label="Delete image"
                >
                  <X size={11} />
                </button>
              </div>
            );
          }
          return (
            <textarea
              key={block.id}
              {...makeTextareaProps(block.id)}
              defaultValue={(block as TextBlock).content}
              placeholder={
                blocks[0].id === block.id && blocks.length === 1
                  ? `Write something in ${activeLabelName}…  (/ for commands)`
                  : ""
              }
              rows={1}
            />
          );
        })}
      </div>

      {/* ── Auto-scroll button (appears on hover when editor overflows) ── */}
      {scrollState.scrollable && (
        <button
          className="note-scroll-btn"
          onClick={scrollEditor}
          title={scrollState.atBottom ? "Scroll to top" : "Scroll to bottom"}
          aria-label={
            scrollState.atBottom ? "Scroll to top" : "Scroll to bottom"
          }
        >
          {scrollState.atBottom ? (
            <ChevronUp size={16} />
          ) : (
            <ChevronDown size={16} />
          )}
        </button>
      )}

      {/* ── Selection transform tooltip ── */}
      {tooltip && (
        <div
          ref={tooltipRef}
          className={`note-transform-tooltip ntt-${phase}`}
          style={{ left: tooltip.x, top: tooltip.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {phase === "idle" &&
            ACTIONS.map(({ key, label }) => (
              <button
                key={key}
                className="ntt-btn"
                onClick={() => runTransform(key)}
              >
                {label}
              </button>
            ))}
          {phase === "idle" && rememberPhase !== "loading" && (
            <>
              <span className="ntt-sep" />
              <button
                className="ntt-btn ntt-remember-btn"
                onClick={runRemember}
                title="Save selected text to memory"
              >
                <Bookmark size={12} />
                <span>Remember this</span>
              </button>
            </>
          )}
          {phase === "idle" && rememberPhase === "loading" && (
            <>
              <span className="ntt-sep" />
              <button className="ntt-btn ntt-active" disabled>
                <span className="ntt-dots">
                  <span />
                  <span />
                  <span />
                </span>
              </button>
            </>
          )}
          {phase === "loading" &&
            ACTIONS.map(({ key, label }) => (
              <button
                key={key}
                className={`ntt-btn${activeAction === key ? " ntt-active" : ""}`}
                disabled
              >
                {activeAction === key ? (
                  <span className="ntt-dots">
                    <span />
                    <span />
                    <span />
                  </span>
                ) : (
                  label
                )}
              </button>
            ))}
          {phase === "loading" && (
            <>
              <span className="ntt-sep" />
              <button className="ntt-btn" disabled>
                <Bookmark size={12} />
                <span>Remember this</span>
              </button>
            </>
          )}
          {phase === "preview" && (
            <div className="ntt-preview">
              <div className="ntt-diff-text">
                {diffParts.map((p, i) => (
                  <span key={i} className={`diff-${p.type}`}>
                    {p.text}{" "}
                  </span>
                ))}
              </div>
              <div className="ntt-preview-actions">
                <button className="ntt-confirm-btn" onClick={confirmTransform}>
                  <Check size={12} /> Accept
                </button>
                <button
                  className="ntt-pill-btn"
                  onClick={() => runTransform(activeAction!, selRange!)}
                >
                  <RotateCcw size={12} /> Retry
                </button>
                <button className="ntt-pill-btn" onClick={resetTransform}>
                  <X size={12} /> Discard
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Slash command menu ── */}
      {slashMenu && slashItems.length > 0 && (
        <div
          ref={slashRef}
          className="note-slash-menu"
          style={{ left: slashMenu.x, top: slashMenu.y }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {slashItems.map((it, i) => {
            const Icon = it.icon;
            return (
              <button
                key={it.key}
                className={`note-slash-item${i === slashIdx ? " active" : ""}`}
                onMouseEnter={() => setSlashIdx(i)}
                onClick={() => chooseSlash(it)}
              >
                <span className="nsi-icon">
                  <Icon size={15} />
                </span>
                <span className="nsi-text">
                  <span className="nsi-label">{it.label}</span>
                  <span className="nsi-desc">{it.desc}</span>
                </span>
                <span className="nsi-alias">/{it.alias}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* ── Generate idea floating box ── */}
      {ideaBox && (
        <div
          ref={ideaRef}
          className="note-idea-box"
          style={{ left: ideaBox.x, top: ideaBox.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="nib-header">
            <Lightbulb size={14} />
            <span>Generate idea</span>
            <button
              className="nib-close"
              onClick={closeIdea}
              aria-label="Discard"
            >
              <X size={14} />
            </button>
          </div>

          {ideaPhase !== "result" && (
            <>
              <textarea
                ref={ideaPromptRef}
                className="nib-prompt"
                placeholder="What should I brainstorm about?"
                disabled={ideaPhase === "loading"}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    generateIdea();
                  }
                }}
              />
              <div className="nib-row">
                <span className="nib-row-label">Length</span>
                <div className="nib-seg">
                  {(["short", "medium", "long"] as IdeaLen[]).map((l) => (
                    <button
                      key={l}
                      className={`nib-seg-btn${ideaLen === l ? " active" : ""}`}
                      disabled={ideaPhase === "loading"}
                      onClick={() => setIdeaLen(l)}
                    >
                      {l[0].toUpperCase() + l.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="nib-row nib-row-slider">
                <span className="nib-row-label">Style</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={variative}
                  disabled={ideaPhase === "loading"}
                  onChange={(e) => setVariative(Number(e.target.value))}
                  className="nib-slider"
                />
              </div>
              <div className="nib-slider-ends">
                <span>Concise</span>
                <span>Variative</span>
              </div>
              <div className="nib-actions">
                <button
                  className="ntt-confirm-btn"
                  onClick={generateIdea}
                  disabled={ideaPhase === "loading"}
                >
                  {ideaPhase === "loading" ? (
                    <span className="ntt-dots">
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : (
                    <>
                      <Check size={12} /> Generate
                    </>
                  )}
                </button>
                <button className="ntt-pill-btn" onClick={closeIdea}>
                  <X size={12} /> Discard
                </button>
              </div>
            </>
          )}

          {ideaPhase === "result" && (
            <>
              <div className="nib-result">{ideaResult}</div>
              <div className="nib-actions">
                <button className="ntt-confirm-btn" onClick={insertIdea}>
                  <Check size={12} /> Insert
                </button>
                <button className="ntt-pill-btn" onClick={generateIdea}>
                  <RotateCcw size={12} /> Regenerate
                </button>
                <button className="ntt-pill-btn" onClick={closeIdea}>
                  <X size={12} /> Discard
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Image viewer modal ── */}
      {imageModal && (
        <div
          className="img-modal-overlay"
          onMouseDown={() => setImageModal(null)}
        >
          <div
            ref={imgModalRef}
            className="img-modal"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* toolbar */}
            <div className="img-modal-toolbar">
              <button
                className="imt-btn"
                title="Rotate left"
                onClick={() =>
                  setImageModal(
                    (m) => m && { ...m, rotate: (m.rotate - 90 + 360) % 360 },
                  )
                }
              >
                <RotateCcw size={15} />
              </button>
              <button
                className="imt-btn"
                title="Rotate right"
                onClick={() =>
                  setImageModal(
                    (m) => m && { ...m, rotate: (m.rotate + 90) % 360 },
                  )
                }
              >
                <RotateCw size={15} />
              </button>
              <div className="imt-divider" />
              <button
                className={`imt-btn${imageModal.flipH ? " imt-active" : ""}`}
                title="Flip horizontal"
                onClick={() =>
                  setImageModal((m) => m && { ...m, flipH: !m.flipH })
                }
              >
                <FlipHorizontal size={15} />
              </button>
              <button
                className={`imt-btn${imageModal.flipV ? " imt-active" : ""}`}
                title="Flip vertical"
                onClick={() =>
                  setImageModal((m) => m && { ...m, flipV: !m.flipV })
                }
              >
                <FlipVertical size={15} />
              </button>
              <div className="imt-divider" />
              <button
                className="imt-btn"
                title="Zoom out"
                onClick={() =>
                  setImageModal(
                    (m) => m && { ...m, zoom: Math.max(0.1, m.zoom / 1.25) },
                  )
                }
              >
                <ZoomOut size={15} />
              </button>
              <span className="imt-zoom-pct">
                {Math.round(imageModal.zoom * 100)}%
              </span>
              <button
                className="imt-btn"
                title="Zoom in"
                onClick={() =>
                  setImageModal(
                    (m) => m && { ...m, zoom: Math.min(8, m.zoom * 1.25) },
                  )
                }
              >
                <ZoomIn size={15} />
              </button>
              <div className="imt-divider" />
              <button
                className="imt-btn imt-reset"
                title="Reset"
                onClick={() =>
                  setImageModal(
                    (m) =>
                      m && {
                        ...m,
                        zoom: 1,
                        rotate: 0,
                        flipH: false,
                        flipV: false,
                        panX: 0,
                        panY: 0,
                      },
                  )
                }
              >
                Reset
              </button>
              <button
                className="imt-btn imt-close"
                title="Close (Esc)"
                onClick={() => setImageModal(null)}
              >
                <X size={15} />
              </button>
            </div>

            {/* canvas */}
            <div
              className={`img-modal-canvas${imgDragging ? " dragging" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault();
                imgDragRef.current = { x: e.clientX, y: e.clientY };
                setImgDragging(true);
              }}
              onWheel={(e) => {
                e.preventDefault();
                const f = e.deltaY < 0 ? 1.12 : 1 / 1.12;
                const rect = e.currentTarget.getBoundingClientRect();
                const cx = e.clientX - (rect.left + rect.width / 2);
                const cy = e.clientY - (rect.top + rect.height / 2);
                setImageModal((m) => {
                  if (!m) return m;
                  const newZoom = Math.max(0.1, Math.min(8, m.zoom * f));
                  const af = newZoom / m.zoom; // actual factor after clamping
                  return {
                    ...m,
                    zoom: newZoom,
                    panX: cx + (m.panX - cx) * af,
                    panY: cy + (m.panY - cy) * af,
                  };
                });
              }}
              onDoubleClick={() =>
                setImageModal((m) => m && { ...m, zoom: 1, panX: 0, panY: 0 })
              }
            >
              <img
                src={imageModal.src}
                className="img-modal-img"
                style={{
                  transform: `translate(${imageModal.panX}px, ${imageModal.panY}px) rotate(${imageModal.rotate}deg) scaleX(${imageModal.flipH ? -1 : 1}) scaleY(${imageModal.flipV ? -1 : 1}) scale(${imageModal.zoom})`,
                  transition: imgDragging
                    ? "none"
                    : "transform 0.12s cubic-bezier(0.22,1,0.36,1)",
                }}
                draggable={false}
                alt=""
              />
            </div>
          </div>
        </div>
      )}

      {openEvent && (
        <EventModal event={openEvent} onClose={() => setOpenEvent(null)} />
      )}
      {dayOpen && (
        <DayEventsModal dateKey={dateKey} onClose={() => setDayOpen(false)} />
      )}
      {creating && (
        <EventModal
          createForDate={dateKey}
          onClose={() => setCreating(false)}
        />
      )}

      {/* ── Label right-click context menu (portaled to escape column clipping) ── */}
      {ctxMenu &&
        typeof document !== "undefined" &&
        (() => {
          const l = labels.find((x) => x.id === ctxMenu.labelId);
          if (!l) return null;
          const canDelete = !l.isDefault && labels.length > 1;
          return createPortal(
            <div
              ref={ctxMenuRef}
              className="label-ctx-menu"
              style={{ left: ctxMenu.x, top: ctxMenu.y }}
            >
              <button className="lcm-item" onClick={() => startRename(l.id)}>
                <Pencil size={14} /> Rename
              </button>
              {canDelete ? (
                <button
                  className="lcm-item danger"
                  onClick={() => requestDelete(l.id)}
                >
                  <Trash2 size={14} /> Delete
                </button>
              ) : (
                <div className="lcm-note">Default label · protected</div>
              )}
            </div>,
            document.body,
          );
        })()}

      {/* ── Delete-label confirmation modal ── */}
      {deleteLabelId &&
        (() => {
          const l = labels.find((x) => x.id === deleteLabelId);
          if (!l) return null;
          return (
            <LabelDeleteModal
              label={l}
              labels={labels}
              onClose={() => setDeleteLabelId(null)}
              onDeleted={(id) => {
                setLabels(loadLabels());
                if (activeLabelRef.current === id) setActiveLabel("general");
              }}
            />
          );
        })()}

      {/* ── Remember-this toast (portaled to body for fixed positioning) ── */}
      {rememberToast &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className={`mem-toast${rememberToast.kind === "error" ? " mem-toast-error" : ""}`}
            role="status"
          >
            {rememberToast.kind === "error" ? (
              <AlertCircle size={14} />
            ) : (
              <CheckCircle2 size={14} />
            )}
            <span>{rememberToast.message}</span>
            {rememberToast.badge && (
              <span
                className={`memhint-kind memhint-kind-${rememberToast.badge === "Temporary" ? "temp" : "fund"}`}
              >
                {rememberToast.badge}
              </span>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
