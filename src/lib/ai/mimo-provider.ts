/**
 * MiMo (Xiaomi MiMo) AI provider — OpenAI-compatible.
 *
 * Base URL default: https://api.xiaomimimo.com/v1
 * Chat endpoint: POST /v1/chat/completions (OpenAI-compatible SSE streaming)
 * Model list:      GET  /v1/models        (OpenAI-compatible)
 * Auth:            Authorization: Bearer <api_key>
 *
 * MiMo models (real API IDs, as confirmed by GET /v1/models):
 *   mimo-v2.5-pro   — flagship reasoning model
 *   mimo-v2.5       — general chat model
 *   mimo-v2-omni    — multimodal / vision model (accepts images)
 *   mimo-v2-flash   — fast lightweight model
 *   mimo-v2-pro     — previous-gen reasoning
 *
 * Model names are configurable. We default to mimo-v2.5-pro.
 */

import type { AiProvider, ChatMessage, ProviderName } from "./providers";
import { getSetting } from "../db";

const DEFAULT_MIMO_BASE_URL = "https://api.xiaomimimo.com/v1";
const DEFAULT_MIMO_MODEL = "mimo-v2.5-pro";
const MIMO_REASONING_MAX_TOKENS = 4096;
const MIMO_CHAT_MAX_TOKENS = 16384;
const MIMO_HEALTH_CHECK_MAX_TOKENS = 32;

export function normalizeMimoBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/v1") ? trimmed.slice(0, -3) : trimmed;
}

export function normalizeMimoModelId(model: string): string {
  const trimmed = model.trim();
  return trimmed.startsWith("XiaomiMiMo/")
    ? trimmed.slice("XiaomiMiMo/".length)
    : trimmed;
}

function getMimoBaseUrl(): string {
  return normalizeMimoBaseUrl(
    getSetting("mimo_base_url") || DEFAULT_MIMO_BASE_URL,
  );
}

function getMimoApiKey(): string | null {
  return getSetting("mimo_api_key") || null;
}

export const mimoProvider: AiProvider = {
  name: "MiMo",
  id: "mimo" as ProviderName,

  async chatStream(opts): Promise<{ stream: ReadableStream<string> }> {
    const apiKey = getMimoApiKey();
    if (!apiKey) throw new Error("NO_API_KEY");

    const baseUrl = getMimoBaseUrl();
    const model = normalizeMimoModelId(
      opts.model || getSetting("mimo_default_model") || DEFAULT_MIMO_MODEL,
    );
    const isThinkingModel =
      opts.thinking ||
      model.toLowerCase().includes("rl") ||
      model.toLowerCase().includes("reasoner") ||
      model.toLowerCase().includes("reasoning") ||
      model.toLowerCase().includes("pro");

    // Reasoning models (Pro, RL, Reasoner) get a tight token budget to
    // prevent infinite thinking loops.  Chat / vision models get a much
    // larger budget because they may silently consume tokens on internal
    // reasoning_content that the client never sees.
    const maxTokens = isThinkingModel
      ? MIMO_REASONING_MAX_TOKENS
      : MIMO_CHAT_MAX_TOKENS;

    const body: Record<string, unknown> = {
      model,
      messages: opts.messages,
      stream: true,
      max_tokens: maxTokens,
    };

    // Reasoning/thinking models don't support temperature — omit it.
    // Chat models can use temperature.
    if (!isThinkingModel) {
      body.temperature = opts.temperature ?? 0.7;
    }

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (e: any) {
      if (e?.name === "TimeoutError") {
        throw new Error(
          "MiMo request timed out. Check your network or base URL.",
        );
      }
      throw new Error(
        `Cannot reach MiMo at ${baseUrl}. Check your base URL and network.`,
      );
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const status = res.status;

      if (status === 401 || status === 403) {
        throw new Error("Invalid MiMo API key. Check your key in Settings.");
      }
      if (status === 404) {
        throw new Error(
          `Model "${model}" not found. Check the model name in Settings.`,
        );
      }
      if (status === 429) {
        throw new Error(
          "MiMo rate limit reached. Wait a moment, then try again.",
        );
      }
      throw new Error(`MiMo error ${status}: ${text.slice(0, 300)}`);
    }

    if (!res.body) {
      throw new Error("MiMo returned an empty response body.");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    // Re-stream MiMo SSE (OpenAI-compatible) as plain text tokens.
    const stream = new ReadableStream<string>({
      async start(controller) {
        let buffer = "";
        let emittedContent = false;
        let reasoningChars = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith("data:")) continue;
              const data = trimmed.slice(5).trim();
              if (data === "[DONE]") continue;
              try {
                const json = JSON.parse(data);
                const choice = json?.choices?.[0];
                if (!choice) continue;
                const delta = choice.delta;

                // Count reasoning_content tokens (skip emitting — per
                // AGENTS.md rules, reasoning tokens must not be streamed
                // to the user to avoid encouraging the model to keep
                // reasoning instead of answering).
                if (delta?.reasoning_content) {
                  reasoningChars += String(delta.reasoning_content).length;
                }

                const token = delta?.content;
                if (token) {
                  emittedContent = true;
                  controller.enqueue(token);
                }

                // Detect truncation (model hit max_tokens mid-response).
                if (choice.finish_reason === "length") {
                  const reasoningTokens = Math.ceil(reasoningChars / 4);
                  console.warn(
                    `[mimo] Response truncated — hit max_tokens=${maxTokens}. ` +
                      `Reasoning consumed ~${reasoningTokens} tokens ` +
                      `(model: ${model}).`,
                  );
                }
              } catch {
                // ignore keep-alive / partial fragments
              }
            }
          }

          if (!emittedContent) {
            const fallbackBody = {
              ...body,
              stream: false,
              max_tokens: maxTokens,
            };
            const fallback = await fetch(`${baseUrl}/v1/chat/completions`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`,
              },
              body: JSON.stringify(fallbackBody),
              signal: AbortSignal.timeout(60_000),
            });

            if (!fallback.ok) {
              const text = await fallback.text().catch(() => "");
              throw new Error(
                `MiMo fallback error ${fallback.status}: ${text.slice(0, 300)}`,
              );
            }

            const json = await fallback.json();
            const content = json?.choices?.[0]?.message?.content;
            if (!content) {
              throw new Error("MiMo returned no answer content.");
            }
            controller.enqueue(content);
          }
        } finally {
          controller.close();
        }
      },
    });

    return { stream };
  },

  async chatComplete(messages: ChatMessage[], model?: string): Promise<string> {
    const apiKey = getMimoApiKey();
    if (!apiKey) throw new Error("NO_API_KEY");

    const baseUrl = getMimoBaseUrl();
    const resolvedModel = normalizeMimoModelId(
      model || getSetting("mimo_default_model") || DEFAULT_MIMO_MODEL,
    );

    const isThinkingModel =
      resolvedModel.toLowerCase().includes("rl") ||
      resolvedModel.toLowerCase().includes("reasoner") ||
      resolvedModel.toLowerCase().includes("reasoning") ||
      resolvedModel.toLowerCase().includes("pro");

    const maxTokens = isThinkingModel
      ? MIMO_REASONING_MAX_TOKENS
      : MIMO_CHAT_MAX_TOKENS;

    const reqBody: Record<string, unknown> = {
      model: resolvedModel,
      messages,
      stream: false,
      max_tokens: maxTokens,
    };

    // Reasoning/thinking models don't support temperature — omit it.
    if (!isThinkingModel) {
      reqBody.temperature = 0.7;
    }

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(reqBody),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (e: any) {
      if (e?.name === "TimeoutError") {
        throw new Error("MiMo request timed out.");
      }
      throw new Error(`Cannot reach MiMo at ${baseUrl}.`);
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (res.status === 401 || res.status === 403) {
        throw new Error("Invalid MiMo API key.");
      }
      if (res.status === 404) {
        throw new Error(`Model "${resolvedModel}" not found.`);
      }
      throw new Error(`MiMo error ${res.status}: ${text.slice(0, 300)}`);
    }

    const data = await res.json();
    return data?.choices?.[0]?.message?.content ?? "";
  },

  async healthCheck(): Promise<{ ok: boolean; error?: string }> {
    const apiKey = getMimoApiKey();
    if (!apiKey) {
      return { ok: false, error: "No MiMo API key saved yet." };
    }

    const baseUrl = getMimoBaseUrl();
    const model = normalizeMimoModelId(
      getSetting("mimo_default_model") || DEFAULT_MIMO_MODEL,
    );
    const isThinkingModel =
      model.toLowerCase().includes("rl") ||
      model.toLowerCase().includes("reasoner") ||
      model.toLowerCase().includes("reasoning") ||
      model.toLowerCase().includes("pro");

    const reqBody: Record<string, unknown> = {
      model,
      messages: [{ role: "user", content: "Reply with just the word: OK" }],
      stream: false,
      max_tokens: MIMO_HEALTH_CHECK_MAX_TOKENS,
    };

    if (!isThinkingModel) {
      reqBody.temperature = 0;
    }

    try {
      const res = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(reqBody),
        signal: AbortSignal.timeout(30_000),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        if (res.status === 401 || res.status === 403) {
          return { ok: false, error: "Invalid MiMo API key." };
        }
        if (res.status === 404) {
          return { ok: false, error: `Model "${model}" not found.` };
        }
        return {
          ok: false,
          error: `MiMo error ${res.status}: ${text.slice(0, 300)}`,
        };
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content ?? "";
      return content.trim().toUpperCase().startsWith("OK")
        ? { ok: true }
        : { ok: false, error: "Unexpected response from MiMo." };
    } catch (e: any) {
      if (e?.name === "TimeoutError") {
        return { ok: false, error: "MiMo test timed out." };
      }
      return {
        ok: false,
        error: `Cannot reach MiMo at ${baseUrl}. Check your base URL and network.`,
      };
    }
  },

  async listModels(): Promise<{ models: string[]; error?: string }> {
    const apiKey = getMimoApiKey();
    if (!apiKey) return { models: [], error: "No API key configured." };

    return {
      models: [
        "mimo-v2.5-pro",
        "mimo-v2.5",
        "mimo-v2-omni",
        "mimo-v2-flash",
        "mimo-v2-pro",
      ],
    };
  },
};
