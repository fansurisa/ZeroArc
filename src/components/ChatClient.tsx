"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Menu,
  ThumbsUp,
  ThumbsDown,
  RotateCcw,
  Scissors,
  Briefcase,
  Copy,
  Check,
  Trash2,
  CalendarCheck,
  ArrowUpRight,
  Reply,
  ImagePlus,
  X,
  ChevronDown,
  ChevronUp,
  Square,
} from "lucide-react";
import { useSidebar } from "@/components/SidebarContext";
import { useDisplaySettings } from "@/components/DisplaySettingsContext";
import ReplyPreview, {
  type ReplyContext,
  buildReplyPreview,
} from "@/components/ReplyPreview";
import {
  parseReminderFromMessage,
  addEvent,
  getEvents,
  relativeLabel,
  formatTime,
  EventType,
  EVENTS_CHANGED,
} from "@/lib/calendar";
import {
  getModelLabel,
  supportsThinking,
  supportsVision,
  isValidModel,
  logModelSelection,
  logAiRequest,
  getAllModels,
  findModel,
  getModelBadges,
  mergeDynamicModels,
  mergeOllamaModels,
} from "@/lib/models";
import { detectReportIntent, buildReportContext } from "@/lib/report-detector";
import { getDailyNotesByDateRange } from "@/lib/daily-notes";

type MsgMeta = {
  model?: string;
  modelId?: string;
  apiName?: string;
  thinking?: boolean;
  costTier?: string;
  requestedModelId?: string;
  usedModelId?: string;
  fallbackReason?: string;
  tokens?: number;
  estimated?: boolean;
  durationMs?: number;
  timestamp?: string;
  createdAt?: number;
  replyContext?: ReplyContext;
  /** Base64 data URLs of images attached to a user message. */
  images?: string[];
  // Web search metadata
  webSearchUsed?: boolean;
  query?: string;
  provider?: string;
  fallbackUsed?: boolean;
  expansionUsed?: boolean;
  queriesTried?: string[];
  sources?: { title: string; url: string }[];
  error?: string;
};

type Msg = {
  id?: number;
  role: "user" | "assistant";
  content: string;
  meta?: MsgMeta;
};

export default function ChatClient({
  conversationId,
  title: initialTitle,
  initialMessages,
  defaultModel,
}: {
  conversationId: number | null;
  title: string;
  initialMessages: Msg[];
  defaultModel: string;
}) {
  const router = useRouter();
  const { toggle } = useSidebar();
  const [convId, setConvId] = useState<number | null>(conversationId);
  const [title, setTitle] = useState(initialTitle);
  const [messages, setMessages] = useState<Msg[]>(initialMessages);
  const [input, setInput] = useState("");
  const [model, setModel] = useState(defaultModel);
  const [modelOpen, setModelOpen] = useState(false);
  const modelPickerRef = useRef<HTMLDivElement>(null);
  const { s: display } = useDisplaySettings();
  const [thinking, setThinking] = useState(() => {
    if (typeof window !== "undefined")
      return localStorage.getItem("zeroarc.thinking") === "true";
    return false;
  });
  const [forceWeb, setForceWeb] = useState(false);
  const [aiProvider, setAiProvider] = useState<string>("deepseek");
  // Pasted/attached images (base64 data URLs) waiting to be sent.
  const [images, setImages] = useState<string[]>([]);
  // Image lightbox: the full-res src of the image being previewed.
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewOrigin, setPreviewOrigin] = useState({ x: 50, y: 50 });
  const [previewTranslate, setPreviewTranslate] = useState({ x: 0, y: 0 });
  const panStartRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const dragDistRef = useRef(0);
  // Transient hint shown when a paste is rejected (e.g. non-vision model).
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const modelHasVision = supportsVision(model);

  // Persist model selection across page navigations within the same tab
  useEffect(() => {
    localStorage.setItem("zeroarc.model", model);
  }, [model]);

  // Restore model on mount if not explicitly provided
  useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("zeroarc.model");
      // Drop a stale/renamed model id (e.g. an old MiMo id no longer served)
      // so we never resend a model the API rejects.
      if (stored && !isValidModel(stored)) {
        localStorage.removeItem("zeroarc.model");
      } else if (stored && stored !== defaultModel && stored !== model) {
        setModel(stored);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Dynamic model discovery ────────────────────────────────────────────
  // Fetch available models from DeepSeek /models on mount, merge with local
  // registry. Graceful fallback: if the request fails, local DEEPSEEK_MODELS
  // are already in getAllModels().
  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((data) => {
        if (data?.models?.length) {
          // Extract model IDs from the API response and merge into local registry
          const ids = data.models.map((m: { modelId: string }) => m.modelId);
          mergeDynamicModels(ids);
          // Force a re-render so the model picker sees updated models
          setModel((prev) => prev);
        }
      })
      .catch(() => {
        // Silent fallback — local models are always present
      });
  }, []);

  // ── Provider detection & Ollama model discovery ───────────────────────
  useEffect(() => {
    // Fetch provider setting
    fetch("/api/settings")
      .then((r) => r.json())
      .then((s) => {
        const provider = s.aiProvider || "deepseek";
        setAiProvider(provider);
        // If MiMo is selected, make sure the active model is a MiMo model
        // (the picker shows every provider's models, and a stale choice from
        // another provider would be rejected by the MiMo API).
        if (provider === "mimo") {
          setModel((prev) => {
            if (findModel(prev)?.provider === "mimo") return prev;
            return s.mimoDefaultModel && isValidModel(s.mimoDefaultModel)
              ? s.mimoDefaultModel
              : "mimo-v2.5-pro";
          });
        }
        // If Ollama is selected, fetch installed models
        if (provider === "ollama") {
          fetch("/api/ollama/models")
            .then((r) => r.json())
            .then((data) => {
              if (data?.models?.length) {
                const ids = data.models.map((m: { name: string }) => m.name);
                mergeOllamaModels(ids);
                // Set default Ollama model if one is configured
                if (s.ollamaDefaultModel) {
                  setModel(s.ollamaDefaultModel);
                }
                setModel((prev) => prev); // force re-render
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  // Close model picker on outside click
  useEffect(() => {
    if (!modelOpen) return;
    const handler = (e: MouseEvent) => {
      if (
        modelPickerRef.current &&
        !modelPickerRef.current.contains(e.target as Node)
      ) {
        setModelOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [modelOpen]);

  const [busy, setBusy] = useState(false);
  const [memHint, setMemHint] = useState<{
    items: { text: string; kind: string; expires_at: number | null }[];
    skippedDuplicate?: string[];
    skippedLowValue?: string[];
    merged?: string[];
  } | null>(null);
  const [eventToast, setEventToast] = useState<{
    title: string;
    type: EventType;
    when: string;
    eventId: string;
  } | null>(null);
  // Maps an assistant message's DB id → the event it created, so we can render
  // a persistent "open event" chip on that message (survives reloads, since
  // events carry messageId in localStorage).
  const [msgEvents, setMsgEvents] = useState<
    Record<number, { id: string; title: string; type: EventType }>
  >({});
  const [reactions, setReactions] = useState<Record<number, "up" | "down">>({});
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const sendCountRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const isAtBottomRef = useRef(true);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const scrollToAnchorRef = useRef(false);

  // ── Reply-to-highlight feature ──
  const [replyContext, setReplyContext] = useState<ReplyContext | null>(null);
  const [replyTooltip, setReplyTooltip] = useState<{
    x: number;
    y: number;
    messageId: number;
    selectedText: string;
  } | null>(null);
  const replyIgnoreRef = useRef(false);

  /** Walk up from a Selection to find the assistant wrapper + message id. */
  function getTextSelectionInfo() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const text = sel.toString().trim();
    if (!text) return null;

    // Start from either anchor or focus node (Element.closest only works on Elements)
    const anchorEl =
      sel.anchorNode instanceof Element
        ? sel.anchorNode
        : sel.anchorNode?.parentElement;
    const focusEl =
      sel.focusNode instanceof Element
        ? sel.focusNode
        : sel.focusNode?.parentElement;

    const assistantEl =
      anchorEl?.closest?.('[data-role="assistant"]') ??
      focusEl?.closest?.('[data-role="assistant"]');
    if (!assistantEl) return null;

    const msgId = Number(assistantEl.getAttribute("data-message-id") || "0");
    if (!msgId) return null;

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    return { selectedText: text, messageId: msgId, rect };
  }

  function positionTooltip(rect: DOMRect): { x: number; y: number } {
    const tooltipH = 36; // approximate tooltip height
    const gap = 8;
    // Center horizontally above the selection
    let x = rect.left + rect.width / 2;
    let y = rect.top - tooltipH - gap;
    // If not enough space above, place below
    if (y < gap) {
      y = rect.bottom + gap;
    }
    // Clamp to viewport with 12px padding
    x = Math.min(Math.max(x, 60), window.innerWidth - 60);
    y = Math.min(Math.max(y, 8), window.innerHeight - tooltipH - 8);
    return { x, y };
  }

  const showReplyTooltip = useCallback(() => {
    if (replyIgnoreRef.current) {
      replyIgnoreRef.current = false;
      return;
    }
    // rAF so the browser has finalised the selection range
    requestAnimationFrame(() => {
      const info = getTextSelectionInfo();
      if (!info) {
        setReplyTooltip(null);
        return;
      }
      const pos = positionTooltip(info.rect);
      setReplyTooltip({
        x: pos.x,
        y: pos.y,
        messageId: info.messageId,
        selectedText: info.selectedText,
      });
    });
  }, []);

  // Bind to mouseup, pointerup, keyup (for Shift+Arrow selection), and
  // selectionchange (debounced — only show on final settled selection).
  const selTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const onSelectionChange = () => {
      if (selTimerRef.current) clearTimeout(selTimerRef.current);
      selTimerRef.current = setTimeout(showReplyTooltip, 150);
    };
    document.addEventListener("mouseup", showReplyTooltip);
    document.addEventListener("pointerup", showReplyTooltip);
    document.addEventListener("keyup", onSelectionChange);
    document.addEventListener("selectionchange", onSelectionChange);
    return () => {
      document.removeEventListener("mouseup", showReplyTooltip);
      document.removeEventListener("pointerup", showReplyTooltip);
      document.removeEventListener("keyup", onSelectionChange);
      document.removeEventListener("selectionchange", onSelectionChange);
      if (selTimerRef.current) clearTimeout(selTimerRef.current);
    };
  }, [showReplyTooltip]);

  // Dismiss tooltip on Escape, outside click, scroll, or route change
  useEffect(() => {
    if (!replyTooltip) return;
    const dismiss = () => setReplyTooltip(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    const onScroll = () => dismiss();
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", (e) => {
      // Don't dismiss if clicking inside the tooltip
      const target = e.target as HTMLElement;
      if (!target.closest(".reply-tooltip")) dismiss();
    });
    window.addEventListener("scroll", onScroll, { passive: true });
    // Also listen on the chat scroll container
    const chatScroll = scrollRef.current;
    if (chatScroll)
      chatScroll.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
      if (chatScroll) chatScroll.removeEventListener("scroll", onScroll);
    };
  }, [replyTooltip]);

  function handleReplyClick() {
    if (!replyTooltip) return;
    const ctx: ReplyContext = {
      originalMessageId: replyTooltip.messageId,
      originalRole: "assistant",
      selectedText: replyTooltip.selectedText,
      selectedTextPreview: buildReplyPreview(replyTooltip.selectedText),
      createdAt: Date.now(),
    };
    setReplyContext(ctx);
    setReplyTooltip(null);
    replyIgnoreRef.current = true;
    // Focus composer after a tick
    setTimeout(() => taRef.current?.focus(), 50);
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: "smooth",
      });
    });
  }

  // Track whether user is near the bottom of the chat
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const check = () => {
      const threshold = 120;
      const atBottom =
        el.scrollHeight - el.scrollTop - el.clientHeight < threshold;
      isAtBottomRef.current = atBottom;
      setIsAtBottom(atBottom);
    };
    el.addEventListener("scroll", check, { passive: true });
    check();
    return () => el.removeEventListener("scroll", check);
  }, []);

  // Auto-scroll: anchor new user messages to top, or follow stream at bottom
  useEffect(() => {
    if (scrollToAnchorRef.current) {
      scrollToAnchorRef.current = false;
      requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (!el) return;
        const lastUser = el.querySelector(".msg.user:last-of-type");
        if (lastUser) {
          lastUser.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    } else if (isAtBottomRef.current) {
      scrollToBottom();
    }
  }, [messages]);

  function scrollToLastAssistantStart() {
    const el = scrollRef.current;
    if (!el) return;
    const msgs = el.querySelectorAll(".msg.assistant");
    const last = msgs[msgs.length - 1];
    if (last) {
      last.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  // Keep the per-message event chips in sync with the calendar store, so they
  // persist across reloads and disappear if the event is deleted.
  useEffect(() => {
    function sync() {
      if (convId == null) {
        setMsgEvents({});
        return;
      }
      getEvents().then((all) => {
        const map: Record<
          number,
          { id: string; title: string; type: EventType }
        > = {};
        for (const e of all) {
          if (e.chatId === convId && e.messageId != null) {
            map[e.messageId] = { id: e.id, title: e.title, type: e.type };
          }
        }
        setMsgEvents(map);
      });
    }
    sync();
    window.addEventListener(EVENTS_CHANGED, sync);
    return () => window.removeEventListener(EVENTS_CHANGED, sync);
  }, [convId]);

  function autoGrow() {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 160) + "px";
  }

  // ── Image attachments (vision models only) ──────────────────────────────
  const MAX_IMAGES = 4;
  const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

  // Drop any pending images if the user switches to a non-vision model.
  useEffect(() => {
    if (!modelHasVision) setImages([]);
  }, [modelHasVision]);

  // Global Escape key to close image lightbox
  useEffect(() => {
    if (!previewImage) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPreviewImage(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewImage]);

  // Drag-to-pan: window-level mousemove/mouseup while panning
  useEffect(() => {
    if (!isPanning) return;
    function onMove(e: MouseEvent) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      dragDistRef.current = Math.abs(dx) + Math.abs(dy);
      setPreviewTranslate({
        x: panStartRef.current.tx + dx,
        y: panStartRef.current.ty + dy,
      });
    }
    function onUp() {
      setIsPanning(false);
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isPanning]);

  function showPasteHint(msg: string) {
    setPasteHint(msg);
    setTimeout(() => setPasteHint(null), 4000);
  }

  function fileToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
  }

  const noVisionHint =
    "This model can't read images. Switch to MiMo V2 Omni (Vision) to attach images.";

  async function addImageFiles(files: File[]) {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0) return;
    if (!supportsVision(model)) {
      showPasteHint(noVisionHint);
      return;
    }
    const accepted: string[] = [];
    for (const f of imgs) {
      if (f.size > MAX_IMAGE_BYTES) {
        showPasteHint(`"${f.name || "image"}" is larger than 8 MB — skipped.`);
        continue;
      }
      try {
        accepted.push(await fileToDataUrl(f));
      } catch {
        /* ignore unreadable file */
      }
    }
    if (accepted.length === 0) return;
    setImages((prev) => {
      if (prev.length + accepted.length > MAX_IMAGES) {
        showPasteHint(`Up to ${MAX_IMAGES} images per message.`);
      }
      return [...prev, ...accepted].slice(0, MAX_IMAGES);
    });
  }

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const it of Array.from(items)) {
      if (it.kind === "file" && it.type.startsWith("image/")) {
        const f = it.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length === 0) return; // plain text — let the default paste run
    if (!supportsVision(model)) {
      // Don't swallow the paste event; just tell the user why nothing attached.
      showPasteHint(noVisionHint);
      return;
    }
    e.preventDefault(); // we'll handle the image ourselves
    void addImageFiles(files);
  }

  function removeImage(idx: number) {
    setImages((prev) => prev.filter((_, i) => i !== idx));
  }

  async function send(overrideText?: string) {
    const text = (overrideText !== undefined ? overrideText : input).trim();
    // Images only ride along with a normal user send, never the action buttons.
    const attachImages = overrideText === undefined ? images : [];
    if ((!text && attachImages.length === 0) || busy) return;
    setBusy(true);
    setMemHint(null);
    if (overrideText === undefined) {
      setInput("");
      setImages([]);
      if (taRef.current) taRef.current.style.height = "auto";
    }
    // Reset Web toggle after sending
    setForceWeb(false);

    const controller = new AbortController();
    abortRef.current = controller;

    // Capture and clear reply context
    const currentReplyCtx = replyContext;
    setReplyContext(null);

    const startTime = performance.now();
    const next: Msg[] = [
      ...messages,
      {
        role: "user" as const,
        content: text,
        meta:
          currentReplyCtx || attachImages.length
            ? {
                ...(currentReplyCtx ? { replyContext: currentReplyCtx } : {}),
                ...(attachImages.length ? { images: attachImages } : {}),
              }
            : undefined,
      },
      { role: "assistant" as const, content: "" },
    ];
    setMessages(next);
    const aiIdx = next.length - 1;
    // Anchor: scroll the new user message to the top of viewport
    // so previous messages fold above and AI response fills below
    scrollToAnchorRef.current = true;

    let acc = "";
    let effectiveConvId = convId;
    let assistantMsgId: number | null = null;
    let succeeded = false;
    // Only enable thinking for models that support it
    const effectiveThinking = supportsThinking(model) ? thinking : false;
    logModelSelection("send", model, effectiveThinking);
    logAiRequest(model, effectiveThinking);
    // ── Monthly report: gather Daily Notes context before sending ────────
    let reportNotes: string | undefined;
    if (typeof window !== "undefined") {
      const intent = detectReportIntent(text);
      if (intent.isReport && intent.startDate && intent.endDate) {
        const entries = await getDailyNotesByDateRange(
          intent.startDate,
          intent.endDate,
        );
        reportNotes = buildReportContext(
          entries,
          intent.monthName || "",
          intent.year || new Date().getFullYear(),
        );
        // Show a brief loading hint in the assistant placeholder
        const monthLabel = intent.monthName
          ? `${intent.monthName} ${intent.year}`
          : `${intent.startDate} – ${intent.endDate}`;
        const foundMsg =
          entries.length > 0
            ? `Found ${entries.length} note entries for ${monthLabel}.`
            : `No Daily Notes found for ${monthLabel}.`;
        // Update the empty assistant message with the status
        setMessages((prev) => {
          const c = [...prev];
          if (c[aiIdx]) {
            c[aiIdx] = {
              ...c[aiIdx],
              content: `Reading Daily Notes for ${monthLabel}… ${foundMsg}`,
            };
          }
          return c;
        });
      }
    }

    try {
      const body: Record<string, unknown> = {
        conversationId: convId,
        message: text,
        model,
        thinking: effectiveThinking,
        forceWeb,
      };
      if (currentReplyCtx) {
        body.replyContext = currentReplyCtx;
      }
      if (attachImages.length) {
        body.images = attachImages;
      }
      if (reportNotes) {
        body.reportNotes = reportNotes;
      }
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const err = await res.text().catch(() => "Failed");
        updateMsg(aiIdx, `⚠ ${err}`, {
          model: getModelLabel(model),
          durationMs: performance.now() - startTime,
        });
        setBusy(false);
        return;
      }

      const createdId = res.headers.get("X-Conversation-Id");
      if (createdId && !convId) {
        const id = Number(createdId);
        effectiveConvId = id;
        setConvId(id);
        setTitle(text.length > 50 ? text.slice(0, 50) + "…" : text);
        window.history.replaceState(null, "", `/chat/${id}`);
      }

      const msgIdHeader = res.headers.get("X-Message-Id");
      if (msgIdHeader) {
        assistantMsgId = Number(msgIdHeader);
        // Tag the in-flight assistant message so its chip can attach.
        setMessages((prev) => {
          const c = [...prev];
          if (c[aiIdx]) c[aiIdx] = { ...c[aiIdx], id: assistantMsgId! };
          return c;
        });
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        updateMsg(aiIdx, acc);
      }
      succeeded = true;
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        updateMsg(aiIdx, `⚠ Connection error`, {
          model: getModelLabel(model),
          modelId: model,
          apiName: findModel(model)?.apiName ?? model,
          thinking: effectiveThinking,
          costTier: findModel(model)?.costTier,
          durationMs: performance.now() - startTime,
        });
      }
    } finally {
      abortRef.current = null;
      const duration = performance.now() - startTime;
      const tokens = Math.ceil(acc.length / 4);
      updateMsg(aiIdx, acc || "⚠ No response", {
        model: getModelLabel(model),
        modelId: model,
        apiName: findModel(model)?.apiName ?? model,
        thinking: effectiveThinking,
        costTier: findModel(model)?.costTier,
        tokens,
        estimated: true,
        durationMs: duration,
        timestamp: new Date().toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }),
      });
      setBusy(false);
      router.refresh();
      // Only act on a genuinely successful reply — never create reminders or
      // burn an extraction call when the request errored or returned nothing.
      if (succeeded && acc.trim()) {
        sendCountRef.current += 1;
        // Memory extraction is a full extra LLM call; throttle to ~every 3rd
        // turn instead of every message (it reads the last 6 messages anyway).
        if (effectiveConvId && sendCountRef.current % 3 === 1) {
          extractMemory(effectiveConvId);
        }
        await maybeCreateReminder(text, effectiveConvId, assistantMsgId);
      }
    }
  }

  async function regenerate(msgIdx: number) {
    const userMsg = messages[msgIdx - 1];
    if (!userMsg || userMsg.role !== "user" || busy) return;
    setBusy(true);
    // Reset the assistant slot to loading
    setMessages((prev) => {
      const c = [...prev];
      c[msgIdx] = { ...c[msgIdx], content: "", meta: undefined };
      return c;
    });

    const startTime = performance.now();
    let acc = "";
    const effectiveThinking = supportsThinking(model) ? thinking : false;
    logModelSelection("regenerate", model, effectiveThinking);
    logAiRequest(model, effectiveThinking);
    try {
      const body: Record<string, unknown> = {
        conversationId: convId,
        message: userMsg.content,
        model,
        thinking: effectiveThinking,
        forceWeb,
      };
      if (userMsg.meta?.replyContext) {
        body.replyContext = userMsg.meta.replyContext;
      }
      const controller = new AbortController();
      abortRef.current = controller;
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (res.ok && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          updateMsg(msgIdx, acc);
        }
      }
    } catch {
    } finally {
      abortRef.current = null;
      const duration = performance.now() - startTime;
      updateMsg(msgIdx, acc || "⚠ No response", {
        model: getModelLabel(model),
        modelId: model,
        apiName: findModel(model)?.apiName ?? model,
        thinking: effectiveThinking,
        costTier: findModel(model)?.costTier,
        tokens: Math.ceil(acc.length / 4),
        estimated: true,
        durationMs: duration,
        timestamp: new Date().toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }),
      });
      setBusy(false);
      router.refresh();
    }
  }

  function stopGeneration() {
    abortRef.current?.abort();
    abortRef.current = null;
  }

  function react(idx: number, val: "up" | "down") {
    setReactions((prev) => ({
      ...prev,
      [idx]: prev[idx] === val ? (undefined as any) : val,
    }));
  }

  async function copyMsg(content: string, idx: number) {
    await navigator.clipboard.writeText(content);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  }

  function updateMsg(idx: number, content: string, meta?: MsgMeta) {
    setMessages((prev) => {
      const c = [...prev];
      c[idx] = { ...c[idx], content, meta: meta || c[idx].meta };
      return c;
    });
  }

  async function maybeCreateReminder(
    userText: string,
    chatId: number | null,
    messageId: number | null,
  ) {
    const parsed = parseReminderFromMessage(userText);
    if (!parsed) return;
    // addEvent fires EVENTS_CHANGED, which the sync effect picks up to render
    // the chip on the matching assistant message.
    const created = await addEvent({
      ...parsed,
      chatId: chatId ?? undefined,
      messageId: messageId ?? undefined,
    });
    const when = relativeLabel(parsed.date);
    const at = parsed.time ? " · " + formatTime(parsed.time) : "";
    setEventToast({
      title: parsed.title,
      type: parsed.type,
      when: when + at,
      eventId: created.id,
    });
    setTimeout(() => setEventToast(null), 8000);
  }

  async function extractMemory(chatId: number) {
    try {
      const r = await fetch("/api/memory/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: chatId }),
      }).then((x) => x.json());
      if (r.calendarEvents?.length) {
        const ev = r.calendarEvents[0];
        window.dispatchEvent(new CustomEvent(EVENTS_CHANGED));
        if (ev.id) {
          const when = relativeLabel(ev.date);
          const at = ev.time ? " · " + formatTime(ev.time) : "";
          setEventToast({
            title: ev.title,
            type: "reminder",
            when: when + at,
            eventId: ev.id,
          });
          setTimeout(() => setEventToast(null), 8000);
        }
      }

      if (r.saved?.length || r.merged?.length) {
        const items = r.saved.map((s: string, i: number) => ({
          text: s,
          kind: r.kinds?.[i] ?? "fundamental",
          expires_at: r.expiries?.[i] ?? null,
        }));
        setMemHint({
          items,
          skippedDuplicate: r.skippedDuplicate?.length
            ? r.skippedDuplicate
            : undefined,
          skippedLowValue: r.skippedLowValue?.length
            ? r.skippedLowValue
            : undefined,
          merged: r.merged?.length ? r.merged : undefined,
        });
        setTimeout(() => setMemHint(null), 8000);
      }
    } catch {}
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  async function deleteChat() {
    if (!convId) return;
    if (!confirm("Delete this chat?")) return;
    await fetch(`/api/conversations/${convId}`, { method: "DELETE" });
    router.push("/");
  }

  function toggleThinking() {
    // Only allow toggling if the current model supports thinking
    if (!supportsThinking(model)) return;
    const next = !thinking;
    setThinking(next);
    localStorage.setItem("zeroarc.thinking", String(next));
  }

  function formatDuration(ms: number): string {
    if (ms < 1000) return `${Math.round(ms)}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
  }

  const widthMap = {
    wide: "1000px",
    normal: "760px",
    narrow: "560px",
  } as const;
  const chatStyle = {
    "--chat-max-width": widthMap[display.width],
  } as React.CSSProperties;

  return (
    <div className="chat-wrap" data-density={display.density} style={chatStyle}>
      {/* Header — title + delete only */}
      <div className="chat-header">
        <button
          className="btn icon mobile-menu-btn"
          onClick={toggle}
          aria-label="Open sidebar"
        >
          <Menu size={18} />
        </button>
        <strong
          style={{
            flex: 1,
            fontSize: 15,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {title}
        </strong>
        {convId && (
          <button
            className="btn icon chat-delete-btn"
            onClick={deleteChat}
            title="Delete chat"
            aria-label="Delete chat"
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>

      {busy && <div className="chat-loading-bar" aria-hidden="true" />}

      {/* Messages */}
      <div className="chat-scroll" ref={scrollRef}>
        <div className="chat-inner">
          {messages.length === 0 && (
            <p className="muted" style={{ textAlign: "center", marginTop: 40 }}>
              Say hi — ZeroArc remembers what matters across chats.
            </p>
          )}
          {messages.map((m, i) => (
            <div
              key={i}
              className={`msg ${m.role}`}
              data-message-id={m.id}
              data-role={m.role}
            >
              <div className="bubble">
                {/* Quote preview on user messages that have reply context */}
                {m.role === "user" && m.meta?.replyContext && (
                  <ReplyPreview
                    ctx={m.meta.replyContext}
                    inline
                    onClick={() => {
                      const target = document.querySelector(
                        `[data-message-id="${m.meta!.replyContext!.originalMessageId}"]`,
                      );
                      if (target) {
                        target.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        });
                        target.classList.add("reply-highlight");
                        setTimeout(
                          () => target.classList.remove("reply-highlight"),
                          2000,
                        );
                      }
                    }}
                  />
                )}
                {m.role === "assistant" ? (
                  m.content ? (
                    <div className="chat-markdown">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {m.content}
                      </ReactMarkdown>
                    </div>
                  ) : busy && i === messages.length - 1 ? (
                    <span className="thinking-dots">
                      <span>.</span>
                      <span>.</span>
                      <span>.</span>
                    </span>
                  ) : (
                    <span className="muted">…</span>
                  )
                ) : (
                  <>
                    {m.meta?.images && m.meta.images.length > 0 && (
                      <div className="msg-images">
                        {m.meta.images.map((src, ii) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={ii}
                            src={src}
                            alt={`attachment ${ii + 1}`}
                            className="msg-image msg-image-clickable"
                            onClick={() => {
                              setPreviewImage(src);
                              setPreviewZoom(1);
                              setPreviewOrigin({ x: 50, y: 50 });
                              setPreviewTranslate({ x: 0, y: 0 });
                            }}
                          />
                        ))}
                      </div>
                    )}
                    {m.content}
                  </>
                )}
                {m.role === "assistant" &&
                  m.content &&
                  m.id != null &&
                  msgEvents[m.id] && (
                    <Link
                      href={`/calendar?event=${msgEvents[m.id]!.id}`}
                      className="msg-event-chip"
                      title="Open in calendar"
                    >
                      <CalendarCheck size={13} />
                      <span>
                        {msgEvents[m.id]!.type === "event"
                          ? "Event created"
                          : "Reminder set"}
                        : {msgEvents[m.id]!.title}
                      </span>
                      <ArrowUpRight size={13} className="msg-event-chip-go" />
                    </Link>
                  )}
                {m.meta && m.role === "assistant" && m.content && (
                  <>
                    {/* Web search sources */}
                    {m.meta.webSearchUsed &&
                      m.meta.sources &&
                      m.meta.sources.length > 0 && (
                        <div className="msg-sources">
                          <span className="msg-sources-label">🌐 Sources</span>
                          {m.meta.sources.slice(0, 5).map((s, si) => (
                            <a
                              key={si}
                              href={s.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="msg-source-link"
                              title={s.title}
                            >
                              {si + 1}. {s.title || s.url}
                            </a>
                          ))}
                        </div>
                      )}
                    {/* Web search error note - only show user-friendly message, not raw provider errors */}
                    {m.meta.webSearchUsed &&
                      !m.meta.sources?.length &&
                      m.meta.error && (
                        <div
                          className="msg-sources msg-sources-error"
                          style={{
                            background: "var(--panel)",
                            border: "1px solid var(--border)",
                            color: "var(--muted)",
                            padding: "8px 12px",
                            borderRadius: "var(--radius-sm)",
                            fontSize: "0.85em",
                          }}
                        >
                          🌐 I couldn't retrieve live web results right now. Try
                          a more specific query (e.g., "Makan Bergizi Gratis
                          Indonesia latest news").
                        </div>
                      )}
                    <div className="msg-meta">
                      {(() => {
                        const parts: string[] = [];
                        // Model label + API ID
                        if (m.meta.model) {
                          parts.push(m.meta.model);
                          const apiName =
                            m.meta.apiName || m.meta.modelId || "";
                          if (apiName && apiName !== m.meta.model) {
                            parts.push(`api: ${apiName}`);
                          }
                        }
                        // Thinking indicator
                        if (m.meta.thinking) parts.push("Thinking: On");
                        // Cost tier
                        if (m.meta.costTier && m.meta.costTier !== "unknown") {
                          const tierLabel =
                            m.meta.costTier === "cheap"
                              ? "💸"
                              : m.meta.costTier === "medium"
                                ? "💰"
                                : m.meta.costTier === "expensive"
                                  ? "🧨"
                                  : "";
                          if (tierLabel) {
                            parts.push(
                              `${tierLabel} ${m.meta.costTier.charAt(0).toUpperCase() + m.meta.costTier.slice(1)}`,
                            );
                          }
                        }
                        // Fallback warning
                        if (m.meta.fallbackReason) {
                          parts.push(`⚠ Fallback: ${m.meta.fallbackReason}`);
                        }
                        // Web search status
                        if (m.meta.webSearchUsed) {
                          if (m.meta.expansionUsed) {
                            parts.push(
                              "🌐 Web search: retried with expanded queries",
                            );
                          } else if (m.meta.fallbackUsed) {
                            parts.push("🌐 Web search: fallback to Wikipedia");
                          } else if (m.meta.error && !m.meta.sources?.length) {
                            parts.push("🌐 Web search: unavailable");
                          } else {
                            parts.push("🌐 Web search: completed");
                          }
                        }
                        // Tokens
                        if (m.meta.tokens != null) {
                          parts.push(
                            `${m.meta.estimated ? "~" : ""}${m.meta.tokens.toLocaleString()} tokens`,
                          );
                        }
                        // Duration
                        if (m.meta.durationMs != null) {
                          parts.push(formatDuration(m.meta.durationMs));
                        }
                        // Timestamp
                        const ts =
                          m.meta.createdAt ||
                          (m.meta.timestamp
                            ? new Date(m.meta.timestamp).getTime()
                            : null);
                        if (ts) {
                          parts.push(
                            new Date(ts).toLocaleTimeString("en-US", {
                              hour: "numeric",
                              minute: "2-digit",
                              hour12: true,
                            }),
                          );
                        }
                        return parts.join(" · ");
                      })()}
                    </div>
                  </>
                )}
              </div>

              {/* Action bar — only on completed assistant messages */}
              {m.role === "assistant" &&
                m.content &&
                !(busy && i === messages.length - 1) && (
                  <div className="msg-actions">
                    <button
                      className={`msg-react-btn${reactions[i] === "up" ? " active" : ""}`}
                      onClick={() => react(i, "up")}
                      title="Good response"
                    >
                      <ThumbsUp size={13} />
                    </button>
                    <button
                      className={`msg-react-btn${reactions[i] === "down" ? " active" : ""}`}
                      onClick={() => react(i, "down")}
                      title="Bad response"
                    >
                      <ThumbsDown size={13} />
                    </button>
                    <div className="msg-actions-divider" />
                    <button
                      className="msg-action-btn"
                      onClick={() => copyMsg(m.content, i)}
                      title="Copy"
                    >
                      {copiedIdx === i ? (
                        <Check size={12} />
                      ) : (
                        <Copy size={12} />
                      )}
                      <span>{copiedIdx === i ? "Copied" : "Copy"}</span>
                    </button>
                    <button
                      className="msg-action-btn"
                      onClick={() => regenerate(i)}
                      disabled={busy}
                      title="Regenerate"
                    >
                      <RotateCcw size={12} />
                      <span>Retry</span>
                    </button>
                    <button
                      className="msg-action-btn"
                      onClick={() =>
                        send(
                          "Please shorten your previous response to be more concise, keeping only the key points.",
                        )
                      }
                      disabled={busy}
                      title="Shorten"
                    >
                      <Scissors size={12} />
                      <span>Shorten</span>
                    </button>
                    <button
                      className="msg-action-btn"
                      onClick={() =>
                        send(
                          "Please rewrite your previous response in a more professional, formal tone.",
                        )
                      }
                      disabled={busy}
                      title="Professional"
                    >
                      <Briefcase size={12} />
                      <span>Professional</span>
                    </button>
                  </div>
                )}
            </div>
          ))}
          {messages.length > 0 && (
            <div className="chat-anchor-spacer" aria-hidden="true" />
          )}
        </div>
      </div>

      {eventToast && (
        <div className="event-toast" role="status">
          <span className="event-toast-icon">
            <CalendarCheck size={16} />
          </span>
          <div className="event-toast-body">
            <strong>
              {eventToast.type === "event" ? "Event added" : "Reminder set"}
            </strong>
            <span className="event-toast-sub">
              {eventToast.title} · {eventToast.when}
            </span>
          </div>
          <Link
            href={`/calendar?event=${eventToast.eventId}`}
            className="event-toast-view"
          >
            View <ArrowUpRight size={13} />
          </Link>
          <div className="event-toast-progress" />
        </div>
      )}
      {memHint && (
        <div className="memhint">
          {memHint.items.length > 0 && (
            <span className="memhint-label">Memory added</span>
          )}
          {memHint.merged && memHint.merged.length > 0 && (
            <span className="memhint-label" style={{ color: "var(--accent)" }}>
              Memory merged
            </span>
          )}
          {memHint.items.map((item, i) => (
            <span key={i} className="memhint-item">
              <span
                className={`memhint-kind memhint-kind-${
                  item.kind === "temporary" ? "temp" : "fund"
                }`}
              >
                {item.kind === "temporary" ? "Temp" : "Fund"}
              </span>
              <span className="memhint-text">{item.text}</span>
              {item.expires_at && (
                <span className="memhint-expiry">
                  · expires {new Date(item.expires_at).toLocaleDateString()}
                </span>
              )}
            </span>
          ))}
          {memHint.skippedDuplicate && memHint.skippedDuplicate.length > 0 && (
            <span className="memhint-item" style={{ opacity: 0.7 }}>
              <span className="memhint-kind memhint-kind-temp">Dup</span>
              <span className="memhint-text">
                Skipped {memHint.skippedDuplicate.length} duplicate
                {memHint.skippedDuplicate.length > 1 ? "s" : ""}
              </span>
            </span>
          )}
          <span className="memhint-actions">
            <a href="/memory" className="memhint-link">
              Manage
            </a>
          </span>
        </div>
      )}

      {/* Reply tooltip — floating near text selection */}
      {replyTooltip && (
        <div
          className="reply-tooltip"
          style={{
            left: replyTooltip.x,
            top: replyTooltip.y,
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button className="reply-tooltip-btn" onClick={handleReplyClick}>
            <Reply size={14} />
            <span>Reply</span>
          </button>
        </div>
      )}

      {/* Composer — model + think inside */}
      <div className="chat-composer-shell">
        {/* Floating scroll button */}
        {messages.length > 0 && (
          <button
            className="chat-scroll-btn"
            onClick={() => {
              if (isAtBottom) {
                scrollToLastAssistantStart();
              } else {
                scrollToBottom();
              }
            }}
            aria-label={
              isAtBottom ? "Scroll to last response start" : "Scroll to bottom"
            }
          >
            {isAtBottom ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        )}
        <div className="chat-composer">
          {/* Reply preview above composer */}
          {replyContext && (
            <ReplyPreview
              ctx={replyContext}
              onRemove={() => setReplyContext(null)}
            />
          )}
          {/* Paste hint (e.g. non-vision model) */}
          {pasteHint && <div className="composer-hint">{pasteHint}</div>}
          {/* Attached image thumbnails */}
          {images.length > 0 && (
            <div className="composer-images">
              {images.map((src, ii) => (
                <div className="composer-image" key={ii}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`attachment ${ii + 1}`} />
                  <button
                    type="button"
                    className="composer-image-remove"
                    onClick={() => removeImage(ii)}
                    title="Remove image"
                    aria-label="Remove image"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <textarea
            ref={taRef}
            className="chat-input"
            rows={1}
            placeholder={
              modelHasVision
                ? "Message ZeroArc… (paste an image)"
                : "Message ZeroArc…"
            }
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              autoGrow();
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
          />
          <div className="composer-footer">
            <div className="composer-left">
              {/* ── Rich model picker ── */}
              <div className="model-picker" ref={modelPickerRef}>
                <button
                  className="model-picker-btn"
                  onClick={() => setModelOpen((o) => !o)}
                  title={`Model: ${getModelLabel(model)}\napi: ${findModel(model)?.apiName ?? model}\nClick to change`}
                  aria-haspopup="listbox"
                  aria-expanded={modelOpen}
                >
                  <span className="model-picker-body">
                    <span className="model-picker-emoji">
                      {aiProvider === "ollama"
                        ? "🏠"
                        : (() => {
                            const m = findModel(model);
                            return m?.mode === "thinking"
                              ? "🧠"
                              : m?.mode === "non-thinking"
                                ? "💬"
                                : "💬";
                          })()}
                    </span>
                    <span className="model-picker-info">
                      <span className="model-picker-label">
                        {getModelLabel(model)}
                      </span>
                      <span className="model-picker-api-id">
                        {findModel(model)?.apiName ?? model}
                        {aiProvider === "ollama" ? " · Local" : ""}
                      </span>
                    </span>
                  </span>
                  <svg
                    className={`model-picker-chevron${modelOpen ? " open" : ""}`}
                    width="10"
                    height="6"
                    viewBox="0 0 10 6"
                    fill="none"
                  >
                    <path
                      d="M1 1L5 5L9 1"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                {modelOpen && (
                  <div className="model-picker-dropdown" role="listbox">
                    <div className="model-picker-header">
                      Select model
                      <button
                        className="model-picker-copy-btn"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const m = findModel(model);
                          const id = m?.apiName ?? model;
                          await navigator.clipboard.writeText(id);
                        }}
                        title="Copy API model ID"
                      >
                        <Copy size={11} />
                      </button>
                    </div>
                    {getAllModels().map((m) => {
                      const badges = getModelBadges(m);
                      const isSelected = m.modelId === model;
                      return (
                        <button
                          key={m.modelId}
                          className={`model-option${isSelected ? " selected" : ""}${m.deprecated ? " deprecated" : ""}`}
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            setModel(m.modelId);
                            setModelOpen(false);
                            // If switching to a non-thinking model, disable thinking
                            if (!m.supportsThinking) {
                              setThinking(false);
                              localStorage.setItem("zeroarc.thinking", "false");
                            }
                          }}
                          title={
                            m.description +
                            (m.warning ? `\n⚠ ${m.warning}` : "")
                          }
                        >
                          <div className="model-option-top">
                            <span className="model-option-emoji">
                              {m.mode === "thinking" ? "🧠" : "💬"}
                            </span>
                            <span className="model-option-label">
                              {m.label}
                              {isSelected && (
                                <span className="model-option-check"> ✓</span>
                              )}
                            </span>
                          </div>
                          <div className="model-option-api-id">
                            api: {m.apiName ?? m.modelId}
                          </div>
                          <div className="model-option-badges">
                            {badges.map((b) => (
                              <span
                                key={b.label}
                                className={`model-badge badge-${b.kind}`}
                                title={
                                  b.kind === "cost"
                                    ? "Cheap = lower token cost · Medium = normal · Expensive = high output cost"
                                    : b.kind === "speed"
                                      ? "Estimated response speed"
                                      : b.kind === "performance"
                                        ? "Estimated quality for reasoning, coding, & general answers"
                                        : b.kind === "deprecated"
                                          ? m.warning || "Legacy model"
                                          : b.kind === "capability"
                                            ? "Model capability"
                                            : ""
                                }
                              >
                                {b.emoji}
                                {b.label}
                              </span>
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ── Think toggle ── */}
              <label
                className={`think-toggle${!supportsThinking(model) ? " disabled" : ""}`}
                title={
                  supportsThinking(model)
                    ? "Thinking mode — model can reason before final answer. Toggle on for complex logic/debugging."
                    : "This model does not support thinking mode. Switch to DeepSeek V4 Pro or a reasoning model."
                }
              >
                <span className="think-label">Think</span>
                <span
                  className={`think-track${thinking && supportsThinking(model) ? " on" : ""}`}
                  onClick={toggleThinking}
                  style={
                    !supportsThinking(model)
                      ? { opacity: 0.4, cursor: "not-allowed" }
                      : undefined
                  }
                >
                  <span className="think-knob" />
                </span>
              </label>

              {/* ── Web toggle ── */}
              <label
                className="think-toggle"
                title={
                  forceWeb
                    ? "Web search will be used for this message."
                    : "Enable to force web search for the next message."
                }
              >
                <span className="think-label">Web</span>
                <span
                  className={`think-track${forceWeb ? " on" : ""}`}
                  onClick={() => setForceWeb((p) => !p)}
                >
                  <span className="think-knob" />
                </span>
              </label>

              {/* ── Attach image (vision models only) ── */}
              {modelHasVision && (
                <>
                  <button
                    type="button"
                    className="composer-attach-btn"
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach image — or just paste (Ctrl+V) one"
                    aria-label="Attach image"
                  >
                    <ImagePlus size={16} />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length) void addImageFiles(files);
                      e.target.value = "";
                    }}
                  />
                </>
              )}
            </div>
            {busy ? (
              <button
                className="stop-btn"
                onClick={stopGeneration}
                aria-label="Stop generating"
              >
                <Square size={14} />
                Stop
              </button>
            ) : (
              <button
                className="send-btn"
                onClick={() => send()}
                disabled={!input.trim() && images.length === 0}
              >
                Send
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Image Lightbox ── */}
      {previewImage && (
        <div
          className="img-lightbox-overlay"
          style={{
            cursor: isPanning
              ? "grabbing"
              : previewZoom > 1
                ? "grab"
                : undefined,
          }}
          onClick={(e) => {
            // Close when clicking the backdrop (not the image itself)
            if (dragDistRef.current > 3) return;
            if (e.target === e.currentTarget) setPreviewImage(null);
          }}
          onMouseDown={(e) => {
            if (previewZoom > 1 && e.button === 0) {
              e.preventDefault();
              dragDistRef.current = 0;
              panStartRef.current = {
                x: e.clientX,
                y: e.clientY,
                tx: previewTranslate.x,
                ty: previewTranslate.y,
              };
              setIsPanning(true);
            }
          }}
          onWheel={(e) => {
            e.preventDefault();
            const delta = e.deltaY > 0 ? -0.15 : 0.15;
            setPreviewZoom((z) => {
              const next = Math.min(Math.max(z + delta, 0.2), 8);
              // Update transform-origin to zoom towards cursor
              const el = e.currentTarget;
              if (!el) return next;
              const rect = el.getBoundingClientRect();
              const xPct = ((e.clientX - rect.left) / rect.width) * 100;
              const yPct = ((e.clientY - rect.top) / rect.height) * 100;
              setPreviewOrigin({ x: xPct, y: yPct });
              return next;
            });
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setPreviewImage(null);
          }}
          tabIndex={-1}
          autoFocus
          role="dialog"
          aria-label="Image preview"
        >
          {/* Close button */}
          <button
            className="img-lightbox-close"
            onClick={() => setPreviewImage(null)}
            title="Close (Esc)"
            aria-label="Close image preview"
          >
            <X size={20} />
          </button>

          {/* Zoom indicator */}
          <div className="img-lightbox-zoom">
            {Math.round(previewZoom * 100)}%
          </div>

          {/* Reset zoom button */}
          <button
            className="img-lightbox-reset"
            onClick={() => {
              setPreviewZoom(1);
              setPreviewOrigin({ x: 50, y: 50 });
              setPreviewTranslate({ x: 0, y: 0 });
            }}
            title="Reset zoom"
          >
            1:1
          </button>

          {/* The image */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewImage}
            alt="Preview"
            className="img-lightbox-img"
            style={{
              transform: `translate(${previewTranslate.x}px, ${previewTranslate.y}px) scale(${previewZoom})`,
              transformOrigin: `${previewOrigin.x}% ${previewOrigin.y}%`,
              transition: isPanning ? "none" : undefined,
            }}
            draggable={false}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
