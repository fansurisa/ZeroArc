import db from "@/lib/db";
import { getTelegramSessionInfo, getBotStatus } from "@/lib/telegram";
import TelegramClient from "@/components/TelegramClient";

export const dynamic = "force-dynamic";

export default function TelegramPage() {
  const status = getBotStatus();
  const session = getTelegramSessionInfo();

  let messages: {
    id: number;
    role: string;
    content: string;
    meta?: Record<string, unknown>;
  }[] = [];

  if (session) {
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

  const statusPayload = status
    ? { state: status.state, detail: status.detail }
    : null;

  return (
    <TelegramClient initialMessages={messages} initialStatus={statusPayload} />
  );
}
