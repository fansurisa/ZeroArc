import { notFound } from 'next/navigation';
import db, { getSetting } from '@/lib/db';
import ChatClient from '@/components/ChatClient';

export const dynamic = 'force-dynamic';

export default function ChatPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const conversation = db
    .prepare('SELECT id, title FROM conversations WHERE id = ?')
    .get(id) as { id: number; title: string } | undefined;
  if (!conversation) notFound();

  // node:sqlite returns null-prototype rows; convert to plain objects so they
  // can be passed from this Server Component into the <ChatClient> Client Component.
  const rows = db
    .prepare('SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY id ASC')
    .all(id) as { role: 'user' | 'assistant'; content: string }[];
  const messages = rows.map((m) => ({ role: m.role, content: m.content }));

  const defaultModel = getSetting('default_model') || 'deepseek-chat';

  return (
    <ChatClient
      conversationId={id}
      title={conversation.title}
      initialMessages={messages}
      defaultModel={defaultModel}
    />
  );
}
