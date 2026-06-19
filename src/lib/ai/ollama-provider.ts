/**
 * Ollama AI provider — communicates with a local Ollama instance.
 *
 * Ollama chat API: POST /api/chat  (streaming enabled via NDJSON)
 * Base URL default: http://localhost:11434 (configurable in Settings).
 *
 * Error handling is user-friendly:
 * - If Ollama isn't running → "Ollama is not running. Start Ollama, then try again."
 * - If model not found → "Model not found. Pull it first with: ollama pull <model>"
 */

import type { AiProvider, ChatMessage, ProviderName } from "./providers";
import { getSetting } from "../db";

function getOllamaBaseUrl(): string {
  return getSetting("ollama_base_url") || "http://localhost:11434";
}

export const ollamaProvider: AiProvider = {
  name: "Ollama Local",
  id: "ollama" as ProviderName,

  async chatStream(opts): Promise<{ stream: ReadableStream<string> }> {
    const baseUrl = getOllamaBaseUrl();
    const model = opts.model || getSetting("ollama_default_model") || "gemma3:4b";

    const body: Record<string, unknown> = {
      model,
      messages: opts.messages,
      stream: true,
      options: { temperature: opts.temperature ?? 0.7 },
    };

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        // Ollama can be slow on first load; give it a generous timeout.
        signal: AbortSignal.timeout(120_000),
      });
    } catch (e: any) {
      if (e?.name === "TimeoutError" || e?.cause?.code === "ECONNREFUSED") {
        throw new Error(
          "Ollama is not running. Start Ollama, then try again.",
        );
      }
      throw new Error(
        `Cannot reach Ollama at ${baseUrl}. Is it running?`,
      );
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (res.status === 404 && text.includes("not found")) {
        throw new Error(
          `Model "${model}" not found. Pull it first with: ollama pull ${model}`,
        );
      }
      throw new Error(`Ollama error ${res.status}: ${text.slice(0, 300)}`);
    }

    if (!res.body) {
      throw new Error("Ollama returned an empty response body.");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    // Ollama streams NDJSON: each line is a JSON object.
    // {"model":"...","created_at":"...","message":{"role":"assistant","content":"Hi"},"done":false}
    const stream = new ReadableStream<string>({
      async start(controller) {
        let buffer = "";
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              try {
                const json = JSON.parse(trimmed);
                const token = json?.message?.content;
                if (token) {
                  controller.enqueue(token);
                }
                // Stop when the final chunk arrives (done: true)
                if (json?.done) {
                  // Flush remaining buffer (should be empty)
                  break;
                }
              } catch {
                // ignore malformed lines
              }
            }
          }
        } finally {
          controller.close();
        }
      },
    });

    return { stream };
  },

  async chatComplete(messages: ChatMessage[], model?: string): Promise<string> {
    const baseUrl = getOllamaBaseUrl();
    const resolvedModel =
      model || getSetting("ollama_default_model") || "gemma3:4b";

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: resolvedModel,
          messages,
          stream: false,
          options: { temperature: 0.7 },
        }),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (e: any) {
      if (e?.cause?.code === "ECONNREFUSED") {
        throw new Error(
          "Ollama is not running. Start Ollama, then try again.",
        );
      }
      throw new Error(`Cannot reach Ollama at ${baseUrl}.`);
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (res.status === 404) {
        throw new Error(
          `Model "${resolvedModel}" not found. Pull it first with: ollama pull ${resolvedModel}`,
        );
      }
      throw new Error(`Ollama error ${res.status}: ${text.slice(0, 300)}`);
    }

    const data = await res.json();
    return data?.message?.content ?? "";
  },

  async healthCheck(): Promise<{ ok: boolean; error?: string }> {
    const baseUrl = getOllamaBaseUrl();
    try {
      const res = await fetch(`${baseUrl}/api/version`, {
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) {
        return { ok: false, error: `Ollama returned ${res.status}` };
      }
      const json = await res.json();
      return { ok: true };
    } catch {
      return {
        ok: false,
        error:
          "Ollama is not running. Start Ollama, then try again.",
      };
    }
  },

  async listModels(): Promise<{ models: string[]; error?: string }> {
    const baseUrl = getOllamaBaseUrl();
    try {
      const res = await fetch(`${baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        return { models: [], error: `Ollama returned ${res.status}` };
      }
      const json = await res.json();
      const models: string[] = (json?.models || []).map(
        (m: { name: string }) => m.name,
      );
      return { models };
    } catch {
      return {
        models: [],
        error:
          "Cannot reach Ollama. Is it running at " + baseUrl + "?",
      };
    }
  },
};
