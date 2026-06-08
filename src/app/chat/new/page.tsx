import { getSetting } from "@/lib/db";
import ChatClient from "@/components/ChatClient";
import { DEFAULT_MODEL } from "@/lib/models";

export const dynamic = "force-dynamic";

export default function NewChatPage() {
  const defaultModel = getSetting("default_model") || DEFAULT_MODEL;

  return (
    <ChatClient
      conversationId={null}
      title="New Chat"
      initialMessages={[]}
      defaultModel={defaultModel}
    />
  );
}
