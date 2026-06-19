import { notFound, redirect } from "next/navigation";
import db, { getSetting } from "@/lib/db";
import ChatClient from "@/components/ChatClient";
import { DEFAULT_MODEL } from "@/lib/models";

export const dynamic = "force-dynamic";

export default function ChatPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const conversation = db
    .prepare("SELECT id, title, source FROM conversations WHERE id = ?")
    .get(id) as { id: number; title: string; source: string } | undefined;
  if (!conversation) notFound();

  // Telegram conversations are read-only; redirect to the dedicated Telegram page.
  if (conversation.source === "telegram") {
    redirect("/telegram");
  }

  const rows = db
    .prepare(
      "SELECT id, role, content, meta FROM messages WHERE conversation_id = ? ORDER BY id ASC",
    )
    .all(id) as {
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

  const defaultModel = getSetting("default_model") || DEFAULT_MODEL;

  return (
    <ChatClient
      conversationId={id}
      title={conversation.title}
      initialMessages={messages}
      defaultModel={defaultModel}
    />
  );
}
