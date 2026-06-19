/**
 * AI Provider abstraction layer.
 *
 * Each provider implements the same interface so ZeroArc can switch between
 * cloud (DeepSeek) and local (Ollama) without duplicating chat logic.
 *
 * The chat route POST /api/chat uses these types to route requests to the
 * selected provider.
 */

import { getSetting } from "../db";
import { DEFAULT_MODEL } from "../models";

/** A single piece of multimodal message content (OpenAI-compatible). */
export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  /** Plain text, or an array of content parts for multimodal (vision) input. */
  content: string | ContentPart[];
};

export type ChatStreamResult = {
  /** A ReadableStream of plain-text tokens (already decoded from upstream). */
  stream: ReadableStream<string>;
};

export type ProviderName = "deepseek" | "ollama" | "mimo";

export type AiProvider = {
  /** Human-readable name shown in Settings and the composer. */
  name: string;
  /** Provider key used in settings (ai_provider). */
  id: ProviderName;

  /**
   * Stream a chat completion. The returned stream emits plain-text tokens
   * one at a time — the chat route accumulates them and saves the full reply.
   */
  chatStream(opts: {
    messages: ChatMessage[];
    model?: string;
    temperature?: number;
    /** Enable reasoning/thinking mode (supported by some models). */
    thinking?: boolean;
  }): Promise<ChatStreamResult>;

  /**
   * Non-streaming completion. Returns the full assistant text.
   * Used by Telegram and memory extraction (extractMemories).
   */
  chatComplete(messages: ChatMessage[], model?: string): Promise<string>;

  /**
   * Quick health check: returns true if the provider is reachable.
   * Used by the "Test connection" button in Settings.
   */
  healthCheck(): Promise<{ ok: boolean; error?: string }>;

  /**
   * Fetch available models from the provider. Returns a list of model IDs
   * that can be shown in the model selector.
   */
  listModels(): Promise<{ models: string[]; error?: string }>;
};

/**
 * Determine which provider to use from settings.
 * Falls back to "deepseek" if the setting is missing or invalid.
 */
export function getProviderType(): ProviderName {
  const raw = getSetting("ai_provider");
  if (raw === "ollama") return "ollama";
  if (raw === "mimo") return "mimo";
  return "deepseek";
}

/**
 * Get the default model for the currently-selected provider.
 */
export function getDefaultModelForProvider(): string {
  const provider = getProviderType();
  if (provider === "ollama") {
    return getSetting("ollama_default_model") || "gemma3:4b";
  }
  if (provider === "mimo") {
    return getSetting("mimo_default_model") || "mimo-v2.5-pro";
  }
  return getSetting("deepseek_default_model") || DEFAULT_MODEL;
}

/**
 * Return the active AiProvider instance based on the current setting.
 * Lazy-imports the provider module to avoid pulling in all providers at once.
 */
export function getActiveProvider(): AiProvider {
  const type = getProviderType();
  if (type === "ollama") {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require("./ollama-provider").ollamaProvider;
  }
  if (type === "mimo") {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require("./mimo-provider").mimoProvider;
  }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require("./deepseek-provider").deepseekProvider;
}
