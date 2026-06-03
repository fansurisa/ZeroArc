import db from "./db";
import {
  getPersonality,
  getDisplayName,
  deepseekComplete,
  ChatMessage,
} from "./deepseek";

export type Memory = { id: number; content: string; created_at: number };

export function getMemories(): Memory[] {
  return db
    .prepare(
      "SELECT id, content, created_at FROM memories ORDER BY created_at DESC",
    )
    .all() as Memory[];
}

export function addMemory(content: string): void {
  const clean = content.trim();
  if (!clean) return;
  db.prepare(
    "INSERT OR IGNORE INTO memories (content, created_at) VALUES (?, ?)",
  ).run(clean, Date.now());
}

export function updateMemory(id: number, content: string): void { const clean = content.trim(); if (!clean) return; db.prepare("UPDATE memories SET content = ? WHERE id = ?").run(clean, id); }

export function deleteMemory(id: number): void {
  db.prepare("DELETE FROM memories WHERE id = ?").run(id);
}

// Build the system prompt for every chat: personality + what we know about the user.
export function buildSystemPrompt(): string {
  const personality = getPersonality();
  const name = getDisplayName();
  const memories = getMemories();

  let prompt = personality;
  if (name) prompt += `\n\nThe user's name is ${name}.`;

  if (memories.length > 0) {
    prompt +=
      "\n\nLong-term memory — important things you remember about the user from past chats:\n" +
      memories.map((m) => `- ${m.content}`).join("\n") +
      "\n\nUse this memory naturally when relevant. Do not recite it back unprompted.";
  }
  return prompt;
}

// Smart extraction: look at the latest exchange and decide if any durable fact
// is worth remembering long-term. Runs after a reply, cheaply, and stores only
// genuinely useful facts (preferences, personal details, ongoing projects, goals).
export async function extractMemories(
  conversationId: number,
): Promise<string[]> {
  const recent = db
    .prepare(
      `SELECT role, content FROM messages
       WHERE conversation_id = ? AND role IN ('user','assistant')
       ORDER BY id DESC LIMIT 6`,
    )
    .all(conversationId)
    .reverse() as { role: string; content: string }[];

  if (recent.length === 0) return [];

  const existing = getMemories()
    .map((m) => `- ${m.content}`)
    .join("\n");

  const transcript = recent
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  const instruction: ChatMessage[] = [
    {
      role: "system",
      content:
        "You maintain a long-term memory about a user. From the conversation snippet, extract ONLY " +
        "durable, important facts worth remembering across future chats: stable preferences, personal " +
        "details (name, location, job), ongoing projects, goals, and strong likes/dislikes. " +
        "Ignore small talk, one-off questions, and anything temporary. Do NOT duplicate facts already known. " +
        "Each fact must be a short, self-contained sentence. " +
        "Respond with ONLY a JSON array of strings. If nothing is worth saving, respond with [].",
    },
    {
      role: "user",
      content:
        `Already known (do not repeat):\n${existing || "(none yet)"}\n\n` +
        `Conversation snippet:\n${transcript}\n\n` +
        "JSON array of new durable facts:",
    },
  ];

  let raw = "";
  try {
    raw = await deepseekComplete(instruction, "deepseek-chat");
  } catch {
    return []; // memory is best-effort; never break the chat over it
  }

  const facts = parseJsonArray(raw);
  const saved: string[] = [];
  for (const f of facts) {
    const clean = f.trim();
    if (clean && clean.length <= 240) {
      addMemory(clean);
      saved.push(clean);
    }
  }
  return saved;
}

// The model sometimes wraps JSON in ```json fences or extra prose — be forgiving.
function parseJsonArray(text: string): string[] {
  if (!text) return [];
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const arr = JSON.parse(match[0]);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
