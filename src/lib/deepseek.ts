import { getSetting } from './db';

export const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

// API key: prefer the one saved in Settings, fall back to an env var.
export function getApiKey(): string | null {
  return getSetting('deepseek_api_key') || process.env.DEEPSEEK_API_KEY || null;
}

export function getDefaultModel(): string {
  return getSetting('default_model') || 'deepseek-chat';
}

export function getPersonality(): string {
  return (
    getSetting('system_prompt') ||
    'You are ZeroArc, a helpful, friendly personal AI assistant. Be concise and warm.'
  );
}

export function getDisplayName(): string {
  return getSetting('display_name') || '';
}

// Low-level call to DeepSeek (OpenAI-compatible). Returns the raw fetch Response.
export async function deepseekChat(opts: {
  messages: ChatMessage[];
  model?: string;
  stream?: boolean;
  temperature?: number;
}): Promise<Response> {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('NO_API_KEY');

  return fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: opts.model || getDefaultModel(),
      messages: opts.messages,
      stream: opts.stream ?? false,
      temperature: opts.temperature ?? 0.7,
    }),
  });
}

// Convenience: a single non-streaming completion, returns the assistant text.
export async function deepseekComplete(
  messages: ChatMessage[],
  model?: string
): Promise<string> {
  const res = await deepseekChat({ messages, model, stream: false });
  if (!res.ok) throw new Error(`DeepSeek error ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? '';
}
