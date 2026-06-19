/**
 * DeepSeek AI provider — wraps the existing deepseek.ts client into the
 * AiProvider interface so the chat route can use a unified abstraction.
 */

import type { AiProvider, ChatMessage, ProviderName } from "./providers";
import {
  getApiKey,
  getDefaultModel,
  type ChatMessage as DeepSeekMessage,
} from "../deepseek";
import { getAllModels } from "../models";

const DEEPSEEK_BASE_URL = "https://api.deepseek.com";

export const deepseekProvider: AiProvider = {
  name: "DeepSeek",
  id: "deepseek" as ProviderName,

  async chatStream(opts): Promise<{ stream: ReadableStream<string> }> {
    const apiKey = getApiKey();
    if (!apiKey) throw new Error("NO_API_KEY");

    const model = opts.model || getDefaultModel();
    const body: Record<string, unknown> = {
      model,
      messages: opts.messages,
      stream: true,
      temperature: opts.temperature ?? 0.7,
    };

    const res = await fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`DeepSeek error ${res.status}: ${text.slice(0, 300)}`);
    }

    if (!res.body) {
      throw new Error("DeepSeek returned an empty response body.");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    // Re-stream DeepSeek's SSE as plain text tokens.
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
              if (!trimmed.startsWith("data:")) continue;
              const data = trimmed.slice(5).trim();
              if (data === "[DONE]") continue;
              try {
                const json = JSON.parse(data);
                const token = json?.choices?.[0]?.delta?.content;
                if (token) {
                  controller.enqueue(token);
                }
              } catch {
                // ignore keep-alive / partial fragments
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

  async chatComplete(
    messages: DeepSeekMessage[],
    model?: string,
  ): Promise<string> {
    const apiKey = getApiKey();
    if (!apiKey) throw new Error("NO_API_KEY");

    const res = await fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model || getDefaultModel(),
        messages,
        stream: false,
        temperature: 0.7,
      }),
    });

    if (!res.ok) {
      throw new Error(`DeepSeek error ${res.status}: ${await res.text()}`);
    }
    const data = await res.json();
    return data?.choices?.[0]?.message?.content ?? "";
  },

  async healthCheck(): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await this.chatComplete([
        { role: "user", content: "Reply with just the word: OK" },
      ]);
      return res.trim() === "OK"
        ? { ok: true }
        : { ok: false, error: "Unexpected response" };
    } catch (e: any) {
      const msg =
        e?.message === "NO_API_KEY"
          ? "No API key saved yet."
          : String(e?.message || e);
      return { ok: false, error: msg };
    }
  },

  async listModels(): Promise<{ models: string[] }> {
    // DeepSeek model list comes from src/lib/models.ts.
    return { models: getAllModels().map((m: any) => m.modelId) };
  },
};
