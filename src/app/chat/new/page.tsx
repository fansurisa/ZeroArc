import { getSetting } from '@/lib/db';
import ChatClient from '@/components/ChatClient';

export const dynamic = 'force-dynamic';

export default function NewChatPage() {
  const defaultModel = getSetting('default_model') || 'deepseek-chat';

  return (
    <ChatClient
      conversationId={null}
      title="New Chat"
      initialMessages={[]}
      defaultModel={defaultModel}
    />
  );
}
