// Shared mapping between the `events` DB row (snake_case) and the client-facing
// CalendarEvent shape (camelCase). Kept out of the route files because Next.js
// only allows HTTP-handler exports from a route module.

export type EventRow = {
  id: string;
  title: string;
  description: string | null;
  date: string;
  time: string | null;
  type: string;
  source: string | null;
  chat_id: number | null;
  message_id: number | null;
  completed: number;
  notified: number;
  created_at: string;
};

export function rowToEvent(r: EventRow) {
  return {
    id: r.id,
    title: r.title,
    description: r.description ?? undefined,
    date: r.date,
    time: r.time ?? undefined,
    type: r.type,
    source: r.source ?? undefined,
    chatId: r.chat_id ?? undefined,
    messageId: r.message_id ?? undefined,
    completed: !!r.completed,
    notified: !!r.notified,
    createdAt: r.created_at,
  };
}
