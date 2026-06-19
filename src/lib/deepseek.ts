import { getSetting } from "./db";
import { DEFAULT_MODEL, supportsThinking, mergeDynamicModels } from "./models";

export const DEEPSEEK_BASE_URL = "https://api.deepseek.com";

/** A single piece of multimodal message content (OpenAI-compatible). */
export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  /** Plain text, or an array of content parts for multimodal (vision) input. */
  content: string | ContentPart[];
};

// API key: prefer the one saved in Settings, fall back to an env var.
export function getApiKey(): string | null {
  return getSetting("deepseek_api_key") || process.env.DEEPSEEK_API_KEY || null;
}

export function getDefaultModel(): string {
  return (
    getSetting("deepseek_default_model") ||
    getSetting("default_model") ||
    DEFAULT_MODEL
  );
}

export function getPersonality(): string {
  return (
    getSetting("system_prompt") ||
    "You are ZeroArc, a helpful, friendly personal AI assistant. Be concise and warm."
  );
}

export function getDisplayName(): string {
  return getSetting("display_name") || "";
}

// Low-level call to DeepSeek (OpenAI-compatible). Returns the raw fetch Response.
export async function deepseekChat(opts: {
  messages: ChatMessage[];
  model?: string;
  stream?: boolean;
  temperature?: number;
  thinking?: boolean;
}): Promise<Response> {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error("NO_API_KEY");

  const model = opts.model || getDefaultModel();

  const body: Record<string, unknown> = {
    model,
    messages: opts.messages,
    stream: opts.stream ?? false,
    temperature: opts.temperature ?? 0.7,
  };

  // If thinking is enabled and the model supports it, include it in the request.
  // The thinking toggle controls whether reasoning tokens are included.
  if (opts.thinking && supportsThinking(model)) {
    body.thinking = true;
  }

  return fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
}

// ── Dynamic model discovery ──────────────────────────────────────────────

interface DeepSeekModelItem {
  id: string;
  object: string;
  owned_by: string;
}

interface DeepSeekModelsResponse {
  object: string;
  data: DeepSeekModelItem[];
}

/**
 * Fetch available models from the DeepSeek /models endpoint and merge them
 * into the local registry. Returns the merged model IDs on success, or null
 * if the request failed (caller should fall back to DEEPSEEK_MODELS).
 */
export async function fetchAndMergeModels(): Promise<string[] | null> {
  const apiKey = getApiKey();
  if (!apiKey) return null;

  try {
    const res = await fetch(`${DEEPSEEK_BASE_URL}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return null;
    const json: DeepSeekModelsResponse = await res.json();
    if (!json?.data?.length) return null;

    const ids = json.data.map((m) => m.id);
    mergeDynamicModels(ids);
    return ids;
  } catch {
    return null;
  }
}

// Convenience: a single non-streaming completion, returns the assistant text.
export async function deepseekComplete(
  messages: ChatMessage[],
  model?: string,
): Promise<string> {
  const res = await deepseekChat({ messages, model, stream: false });
  if (!res.ok)
    throw new Error(`DeepSeek error ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? "";
}
