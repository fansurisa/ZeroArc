import Link from "next/link";
import { Brain, KeyRound, MessageSquare } from "lucide-react";
import db, { getSetting } from "@/lib/db";
import NewChatButton from "@/components/NewChatButton";
import DailyNotesPreviewCard from "@/components/daily-notes/DailyNotesPreviewCard";
import LiveDateTime from "@/components/LiveDateTime";
import AnnouncementBar from "@/components/calendar/AnnouncementBar";

export const dynamic = "force-dynamic";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Still up";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export default function Dashboard() {
  const name = getSetting("display_name") || "";
  const hasKey = !!getSetting("deepseek_api_key");
  const memCount = (
    db.prepare("SELECT COUNT(*) c FROM memories").get() as { c: number }
  ).c;
  const recentChats = db
    .prepare(
      "SELECT id, title FROM conversations WHERE source = 'web' ORDER BY updated_at DESC LIMIT 15",
    )
    .all() as { id: number; title: string }[];

  return (
    <div className="container home">
      <div className="home-header animate-enter">
        <div className="home-header-left">
          <div className="greeting">
            {greeting()}
            {name ? `, ${name}` : ""}
          </div>
          <p className="sub">
            Your personal AI operating layer · {memCount} memories remembered
          </p>
        </div>
        <LiveDateTime />
      </div>

      <AnnouncementBar />

      {!hasKey && (
        <div
          className="card hoverable animate-enter delay-1"
          style={{ marginBottom: 16 }}
        >
          <h3>
            <KeyRound /> Add your DeepSeek API key to start
          </h3>
          <p>
            ZeroArc needs your key to chat.{" "}
            <Link href="/settings" style={{ color: "var(--accent)" }}>
              Open Settings →
            </Link>
          </p>
        </div>
      )}

      <div className="grid stagger" style={{ marginBottom: 22 }}>
        <NewChatButton variant="card" />
        <Link className="action" href="/memory">
          <div className="big">
            <Brain /> Memory
          </div>
          <div className="small">What ZeroArc remembers about you</div>
        </Link>
      </div>

      <div className="animate-enter delay-3">
        <DailyNotesPreviewCard />
      </div>

      {recentChats.length > 0 && (
        <div className="home-chats animate-enter delay-3">
          <h3 className="home-section-title">Recent chats</h3>
          <div className="home-chats-list">
            {recentChats.map((c) => (
              <Link key={c.id} href={`/chat/${c.id}`} className="home-chat-row">
                <MessageSquare size={15} />
                <span>{c.title}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
