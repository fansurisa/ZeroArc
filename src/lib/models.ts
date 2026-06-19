/**
 * Centralized model registry — single source of truth for all model-related
 * logic. Every other file imports from here instead of hardcoding model IDs
 * or labels.
 *
 * Supports:
 * - Rich metadata (cost, speed, performance, thinking, tool-calling)
 * - Dynamic merging with the DeepSeek /models endpoint
 * - Provider separation for future OpenRouter / custom providers
 * - Legacy model deprecation markers
 * - Transparent API model ID display
 */

// ── Types ─────────────────────────────────────────────────────────────────

export type AIModel = {
  provider: "deepseek" | "openrouter" | "custom" | "mimo" | "ollama";
  label: string;
  modelId: string;
  /** The exact model ID sent to the API. Usually same as modelId. */
  apiName: string;
  description: string;
  category: "chat" | "reasoning" | "coding" | "agent" | "experimental";
  mode: "non-thinking" | "thinking";
  supportsThinking: boolean;
  supportsToolCalling?: boolean;
  /** Model accepts image inputs (multimodal vision). */
  supportsVision?: boolean;
  contextWindow?: number;
  maxOutputTokens?: number;
  maxCotTokens?: number;
  inputPriceCacheHitPer1M?: number;
  inputPriceCacheMissPer1M?: number;
  inputPricePer1M?: number;
  outputPricePer1M?: number;
  costTier: "cheap" | "medium" | "expensive" | "unknown";
  performanceTier: "basic" | "good" | "strong" | "best" | "unknown";
  speedTier: "fast" | "medium" | "slow" | "unknown";
  recommendedFor: string[];
  /** Pre-defined badge strings (takes priority over auto-generated badges). */
  badges?: string[];
  deprecated?: boolean;
  warning?: string;
};

/** Lightweight type kept for backward compatibility with existing code. */
export type ModelDef = {
  id: string;
  label: string;
  supportsThinking: boolean;
};

export type ModelBadge = {
  emoji: string;
  label: string;
  kind:
    | "cost"
    | "speed"
    | "performance"
    | "capability"
    | "category"
    | "recommended"
    | "deprecated";
};

// ── Official DeepSeek models (fallback when /models is unavailable) ───────

export const DEEPSEEK_MODELS: AIModel[] = [
  {
    provider: "deepseek",
    label: "DeepSeek V4 Flash",
    modelId: "deepseek-v4-flash",
    apiName: "deepseek-v4-flash",
    description:
      "Fast general model. Best default for normal chat, writing, and daily coding help.",
    category: "chat",
    mode: "non-thinking",
    supportsThinking: false,
    costTier: "cheap",
    speedTier: "fast",
    performanceTier: "good",
    recommendedFor: ["Daily chat", "Writing", "Simple coding"],
    badges: ["💬 Chat", "💸 Cheap", "⚡ Fast", "⭐ Default"],
  },
  {
    provider: "deepseek",
    label: "DeepSeek V4 Pro",
    modelId: "deepseek-v4-pro",
    apiName: "deepseek-v4-pro",
    description:
      "Stronger model for complex reasoning, coding, debugging, and architecture.",
    category: "reasoning",
    mode: "thinking",
    supportsThinking: true,
    costTier: "expensive",
    speedTier: "medium",
    performanceTier: "best",
    recommendedFor: [
      "Complex reasoning",
      "Bug fixing",
      "Architecture",
      "Planning",
    ],
    badges: ["🧠 Thinking", "💰 Higher cost", "⭐ Best"],
  },
  {
    provider: "deepseek",
    label: "DeepSeek Chat Legacy",
    modelId: "deepseek-chat",
    apiName: "deepseek-chat",
    description: "Legacy compatibility alias for non-thinking mode.",
    category: "chat",
    mode: "non-thinking",
    supportsThinking: false,
    costTier: "cheap",
    speedTier: "fast",
    performanceTier: "good",
    recommendedFor: [],
    deprecated: true,
    warning: "Legacy model name. Prefer deepseek-v4-flash.",
    badges: ["💬 Chat", "💸 Cheap", "⚠ Legacy"],
  },
  {
    provider: "deepseek",
    label: "DeepSeek Reasoner Legacy",
    modelId: "deepseek-reasoner",
    apiName: "deepseek-reasoner",
    description: "Legacy compatibility alias for thinking/reasoning mode.",
    category: "reasoning",
    mode: "thinking",
    supportsThinking: true,
    costTier: "medium",
    speedTier: "medium",
    performanceTier: "strong",
    recommendedFor: [],
    deprecated: true,
    warning: "Legacy model name. Prefer deepseek-v4-pro for reasoning.",
    badges: ["🧠 Thinking", "💰 Medium", "⚠ Legacy"],
  },
];

// ── Legacy backward-compatible exports ───────────────────────────────────

/** Lightweight model list for existing code (all models, legacy marked). */
export const MODELS: ModelDef[] = DEEPSEEK_MODELS.map((m) => ({
  id: m.modelId,
  label: m.label + (m.deprecated ? " (legacy)" : ""),
  supportsThinking: m.supportsThinking,
}));

/** Lightweight model list for MiMo provider. */
let _mimoModelDefs: ModelDef[] | null = null;
export function getMimoModelDefs(): ModelDef[] {
  if (!_mimoModelDefs) {
    _mimoModelDefs = MIMO_MODELS.map((m) => ({
      id: m.modelId,
      label: m.label,
      supportsThinking: m.supportsThinking,
    }));
  }
  return _mimoModelDefs;
}

/** @deprecated Use getMimoModelDefs() instead */
export const MIMO_MODEL_DEFS: ModelDef[] = [];

export const DEFAULT_MODEL = "deepseek-v4-flash";

// ── Official MiMo (Xiaomi) models ─────────────────────────────────────

const MIMO_DEFAULT_BASE_MODEL = "mimo-v2.5-pro";

export const MIMO_MODELS: AIModel[] = [
  {
    provider: "mimo",
    label: "MiMo V2.5 Pro",
    modelId: "mimo-v2.5-pro",
    apiName: "mimo-v2.5-pro",
    description:
      "Latest flagship MiMo model. Strong reasoning, math, code, and general tasks.",
    category: "reasoning",
    mode: "thinking",
    supportsThinking: true,
    costTier: "cheap",
    speedTier: "fast",
    performanceTier: "strong",
    recommendedFor: ["Reasoning", "Math", "Code", "Logic", "General"],
    badges: ["🧠 Thinking", "⚡ Fast", "💸 Cheap", "⭐ Default"],
  },
  {
    provider: "mimo",
    label: "MiMo V2.5",
    modelId: "mimo-v2.5",
    apiName: "mimo-v2.5",
    description:
      "General-purpose MiMo V2.5 chat model. Fast, balanced everyday assistant.",
    category: "chat",
    mode: "non-thinking",
    supportsThinking: false,
    costTier: "cheap",
    speedTier: "fast",
    performanceTier: "strong",
    recommendedFor: ["Daily chat", "Writing", "General"],
    badges: ["💬 Chat", "⚡ Fast", "💸 Cheap"],
  },
  {
    provider: "mimo",
    label: "MiMo V2 Omni (Vision)",
    modelId: "mimo-v2-omni",
    apiName: "mimo-v2-omni",
    description:
      "Multimodal MiMo model. Handles text and images — paste a screenshot to ask about it.",
    category: "chat",
    mode: "non-thinking",
    supportsThinking: false,
    supportsVision: true,
    maxOutputTokens: 16384,
    costTier: "cheap",
    speedTier: "fast",
    performanceTier: "good",
    recommendedFor: ["Images", "Screenshots", "Multimodal", "Chat"],
    badges: ["👁 Vision", "🌐 Multimodal", "⚡ Fast", "💸 Cheap"],
  },
  {
    provider: "mimo",
    label: "MiMo V2 Flash",
    modelId: "mimo-v2-flash",
    apiName: "mimo-v2-flash",
    description: "Fast lightweight MiMo model. Best for quick responses.",
    category: "chat",
    mode: "non-thinking",
    supportsThinking: false,
    costTier: "cheap",
    speedTier: "fast",
    performanceTier: "good",
    recommendedFor: ["Speed", "Quick chat", "Simple tasks"],
    badges: ["⚡ Fastest", "💸 Cheap"],
  },
  {
    provider: "mimo",
    label: "MiMo V2 Pro",
    modelId: "mimo-v2-pro",
    apiName: "mimo-v2-pro",
    description:
      "Previous-generation Pro reasoning model. Still solid for logic and code.",
    category: "reasoning",
    mode: "thinking",
    supportsThinking: true,
    costTier: "cheap",
    speedTier: "fast",
    performanceTier: "good",
    recommendedFor: ["Reasoning", "Code"],
    badges: ["🧠 Thinking", "💸 Cheap"],
  },
];

// ── Lookup helpers ────────────────────────────────────────────────────────

/** Flat list of all configured models (used by model selector). */
let _models: AIModel[] = [...DEEPSEEK_MODELS, ...MIMO_MODELS];

export function getAllModels(): AIModel[] {
  return _models;
}

/** Merge dynamically-fetched model IDs with local metadata. */
export function mergeDynamicModels(remoteIds: string[]): void {
  const existing = new Set(_models.map((m) => m.modelId));
  for (const id of remoteIds) {
    if (existing.has(id)) continue;
    existing.add(id);
    // Generate a fallback entry for unknown models
    const isThinking =
      id.toLowerCase().includes("reasoner") ||
      id.toLowerCase().includes("r1") ||
      id.toLowerCase().includes("pro");
    _models.push({
      provider: "deepseek",
      label: id,
      modelId: id,
      apiName: id,
      description: "Dynamically discovered model (metadata unknown).",
      category: "experimental",
      mode: isThinking ? "thinking" : "non-thinking",
      supportsThinking: isThinking,
      costTier: "unknown",
      performanceTier: "unknown",
      speedTier: "unknown",
      recommendedFor: [],
      warning: "Pricing and capabilities not confirmed.",
    });
  }
}

/** Merge Ollama models into the registry. Replaces any previous Ollama entries. */
export function mergeOllamaModels(modelIds: string[]): void {
  // Remove previous Ollama entries
  _models = _models.filter((m) => m.provider !== "ollama");
  for (const id of modelIds) {
    if (!id) continue;
    const label = id.includes(":")
      ? id.replace(/:.*/, "") + " " + id.split(":")[1]!.toUpperCase()
      : id;
    _models.push({
      provider: "ollama",
      label,
      modelId: id,
      apiName: id,
      description: "Local model running via Ollama.",
      category: "chat",
      mode: "non-thinking",
      supportsThinking: false,
      costTier: "cheap",
      performanceTier: "unknown",
      speedTier: "unknown",
      recommendedFor: ["Local chat", "Privacy"],
      badges: ["🏠 Local", "💸 Free", "🔒 Private"],
    });
  }
}

/** Find a model by its id (checks dynamic + static lists). */
export function findModel(modelId: string): AIModel | undefined {
  return _models.find((m) => m.modelId === modelId);
}

/** Resolve a human-readable label from a model id. Falls back to the raw id. */
export function getModelLabel(modelId: string): string {
  return findModel(modelId)?.label ?? modelId;
}

/** Check whether a model id is in the known list. */
export function isValidModel(modelId: string): boolean {
  return _models.some((m) => m.modelId === modelId);
}

/** Return whether the given model supports reasoning / thinking mode. */
export function supportsThinking(modelId: string): boolean {
  return findModel(modelId)?.supportsThinking ?? false;
}

/** Return whether the given model accepts image inputs (vision). */
export function supportsVision(modelId: string): boolean {
  return findModel(modelId)?.supportsVision ?? false;
}

/** Return the model category. */
export function getModelCategory(modelId: string): AIModel["category"] {
  return findModel(modelId)?.category ?? "chat";
}

// ── Cost / performance / speed tier utilities ─────────────────────────────

/** Derive a cost tier from numeric pricing. */
export function getCostTier(
  inputPricePer1M?: number,
  outputPricePer1M?: number,
): AIModel["costTier"] {
  if (inputPricePer1M == null || outputPricePer1M == null) return "unknown";
  const avg = (inputPricePer1M + outputPricePer1M) / 2;
  if (avg <= 1.0) return "cheap";
  if (avg <= 5.0) return "medium";
  return "expensive";
}

// ── Badge generation ──────────────────────────────────────────────────────

const COST_EMOJI: Record<AIModel["costTier"], string> = {
  cheap: "💸",
  medium: "💰",
  expensive: "🧨",
  unknown: "❓",
};

const SPEED_EMOJI: Record<AIModel["speedTier"], string> = {
  fast: "⚡",
  medium: "⏱️",
  slow: "🐢",
  unknown: "❓",
};

const CATEGORY_EMOJI: Record<AIModel["category"], string> = {
  chat: "💬",
  reasoning: "🧠",
  coding: "🧑‍💻",
  agent: "🤖",
  experimental: "🧪",
};

const PERF_LABEL: Record<AIModel["performanceTier"], string> = {
  basic: "Basic",
  good: "Good",
  strong: "Strong",
  best: "Best",
  unknown: "Perf unknown",
};

const COST_LABEL: Record<AIModel["costTier"], string> = {
  cheap: "Cheap",
  medium: "Medium",
  expensive: "Expensive",
  unknown: "Cost unknown",
};

const SPEED_LABEL: Record<AIModel["speedTier"], string> = {
  fast: "Fast",
  medium: "Medium",
  slow: "Slow",
  unknown: "Speed unknown",
};

/** Parse a pre-defined badge string into a ModelBadge object. */
function parseBadgeString(raw: string): ModelBadge | null {
  const match = raw.match(/^(\S+)\s+(.+)$/);
  if (!match) return null;
  const emoji = match[1]!;
  const label = match[2]!;
  let kind: ModelBadge["kind"] = "category";
  if (
    label === "Cheap" ||
    label === "Medium" ||
    label === "Expensive" ||
    label === "Higher cost" ||
    label === "Cost unknown"
  )
    kind = "cost";
  else if (
    label === "Fast" ||
    label === "Medium" ||
    label === "Slow" ||
    label === "Speed unknown"
  )
    kind = "speed";
  else if (
    label === "Basic" ||
    label === "Good" ||
    label === "Strong" ||
    label === "Best" ||
    label === "Perf unknown"
  )
    kind = "performance";
  else if (label === "Thinking" || label === "Tools") kind = "capability";
  else if (label === "Legacy") kind = "deprecated";
  return { emoji, label, kind };
}

/** Build an array of compact badges for a model.
 *  If the model has pre-defined badges, those take priority. */
export function getModelBadges(model: AIModel): ModelBadge[] {
  // If model has pre-defined badge strings, use those
  if (model.badges?.length) {
    const parsed: ModelBadge[] = [];
    for (const raw of model.badges) {
      const b = parseBadgeString(raw);
      if (b) parsed.push(b);
    }
    if (parsed.length > 0) return parsed;
  }

  // Otherwise auto-generate from metadata
  const badges: ModelBadge[] = [];

  // Category
  badges.push({
    emoji: CATEGORY_EMOJI[model.category],
    label: model.category.charAt(0).toUpperCase() + model.category.slice(1),
    kind: "category",
  });

  // Cost
  badges.push({
    emoji: COST_EMOJI[model.costTier],
    label: COST_LABEL[model.costTier],
    kind: "cost",
  });

  // Speed
  badges.push({
    emoji: SPEED_EMOJI[model.speedTier],
    label: SPEED_LABEL[model.speedTier],
    kind: "speed",
  });

  // Performance
  badges.push({
    emoji: model.performanceTier === "unknown" ? "❓" : "⭐",
    label: PERF_LABEL[model.performanceTier],
    kind: "performance",
  });

  // Thinking support
  if (model.supportsThinking) {
    badges.push({
      emoji: "🧠",
      label: "Thinking",
      kind: "capability",
    });
  }

  // Tool calling
  if (model.supportsToolCalling) {
    badges.push({
      emoji: "🛠",
      label: "Tools",
      kind: "capability",
    });
  }

  // Deprecated
  if (model.deprecated) {
    badges.push({
      emoji: "⚠",
      label: "Legacy",
      kind: "deprecated",
    });
  }

  return badges;
}

/** Render badges as a compact string for metadata display. */
export function formatModelBadges(model: AIModel): string {
  return getModelBadges(model)
    .map((b) => `${b.emoji} ${b.label}`)
    .join(" · ");
}

// ── Logging ───────────────────────────────────────────────────────────────

/** Log model selection details in development only. */
export function logModelSelection(
  context: string,
  modelId: string,
  thinking?: boolean,
): void {
  if (process.env.NODE_ENV === "development") {
    const m = findModel(modelId);
    const label = m?.label ?? modelId;
    console.log(
      `[models] ${context} — provider: ${m?.provider ?? "?"}` +
        ` | label: "${label}"` +
        ` | modelId: "${modelId}"` +
        ` | supportsThinking: ${m?.supportsThinking ?? "?"}` +
        (thinking !== undefined ? ` | thinkingEnabled: ${thinking}` : "") +
        ` | costTier: ${m?.costTier ?? "?"}`,
    );
  }
}

/** Dev-only structured log before every request. */
export function logAiRequest(modelId: string, thinkingEnabled: boolean): void {
  if (process.env.NODE_ENV !== "development") return;
  const m = findModel(modelId);
  console.log("[AI Request]", {
    provider: m?.provider ?? "?",
    label: m?.label ?? modelId,
    modelId: m?.modelId ?? modelId,
    apiName: m?.apiName ?? modelId,
    supportsThinking: m?.supportsThinking ?? false,
    thinkingEnabled,
    costTier: m?.costTier ?? "?",
  });
}
