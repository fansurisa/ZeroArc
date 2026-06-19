import { NextResponse } from "next/server";
import db from "@/lib/db";
import { getTelegramSessionInfo } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = getTelegramSessionInfo();
  if (!session) {
    return NextResponse.json(
      { error: "No Telegram session found." },
      { status: 404 },
    );
  }

  const conversation = db
    .prepare("SELECT id, title FROM conversations WHERE id = ?")
    .get(session.conversationId) as
    | { id: number; title: string }
    | undefined;

  if (!conversation) {
    return NextResponse.json(
      { error: "Telegram conversation not found." },
      { status: 404 },
    );
  }

  const rows = db
    .prepare(
      "SELECT id, role, content, meta FROM messages WHERE conversation_id = ? ORDER BY id ASC",
    )
    .all(session.conversationId) as {
    id: number;
    role: "user" | "assistant";
    content: string;
    meta: string | null;
  }[];

  const messages = rows.map((m) => {
    let meta = undefined;
    if (m.meta) {
      try {
        meta = JSON.parse(m.meta);
      } catch {}
    }
    return { id: m.id, role: m.role, content: m.content, meta };
  });

  return NextResponse.json({
    conversation: { id: conversation.id, title: conversation.title },
    messages,
    chatId: session.chatId,
    mode: session.mode,
  });
}
