import { NextResponse } from "next/server";
import db from "@/lib/db";
import {
  resetSession,
  getTelegramSessionInfo,
  getBotStatus,
} from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const session = getTelegramSessionInfo();
  if (!session) {
    return NextResponse.json(
      { error: "No Telegram session to reset." },
      { status: 404 },
    );
  }

  resetSession(session.chatId);

  const newSession = getTelegramSessionInfo();
  const convId = newSession?.conversationId;

  let messages: {
    id: number;
    role: string;
    content: string;
    meta: unknown;
  }[] = [];
  if (convId) {
    const rows = db
      .prepare(
        "SELECT id, role, content, meta FROM messages WHERE conversation_id = ? ORDER BY id ASC",
      )
      .all(convId) as {
      id: number;
      role: string;
      content: string;
      meta: string | null;
    }[];
    messages = rows.map((m) => {
      let meta = undefined;
      if (m.meta) {
        try {
          meta = JSON.parse(m.meta);
        } catch {}
      }
      return { id: m.id, role: m.role, content: m.content, meta };
    });
  }

  return NextResponse.json({
    ok: true,
    conversationId: convId ?? null,
    messages,
    status: getBotStatus(),
  });
}
