import { NextRequest, NextResponse } from "next/server";
import {
  getMemories,
  deleteMemory,
  addMemory,
  updateMemory,
  moveMemoryKind,
  extendExpiry,
  markDone,
  markActive,
  setExpiry,
  classifyMemory,
  suggestExpiry,
  migrateExistingMemories,
} from "@/lib/memory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") as
    | "temporary"
    | "fundamental"
    | null;
  const status = url.searchParams.get("status") || undefined;

  const filter: Parameters<typeof getMemories>[0] = {};
  if (kind) filter.kind = kind;
  if (status) {
    if (status === "active-only" || status === "archived") {
      filter.status = status;
    } else {
      filter.status = status as "active" | "expired" | "completed";
    }
  }

  const memories = getMemories(
    filter.kind || filter.status ? filter : undefined,
  );

  // Map null-prototype rows to plain objects for Client Components
  return NextResponse.json(
    memories.map((m) => ({
      id: m.id,
      content: m.content,
      kind: m.kind,
      expires_at: m.expires_at,
      status: m.status,
      completed_at: m.completed_at,
      created_at: m.created_at,
    })),
  );
}

export async function POST(req: NextRequest) {
  // Read body ONCE — all fields across all actions
  const body = await req.json();
  const { action } = body;

  // ── Actions ──
  if (action === "migrate") {
    const result = migrateExistingMemories();
    return NextResponse.json(result);
  }

  if (action === "move") {
    const { id, kind: targetKind } = body;
    if (id && targetKind) {
      moveMemoryKind(Number(id), targetKind);
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "extend") {
    const { id, days } = body;
    if (id && typeof days === "number") {
      const newExpiry = extendExpiry(Number(id), days);
      return NextResponse.json({ ok: true, expires_at: newExpiry });
    }
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  if (action === "set-expiry") {
    const { id, expires_at: exp } = body;
    if (id) {
      setExpiry(Number(id), exp ?? null);
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "mark-done") {
    const { id } = body;
    if (id) markDone(Number(id));
    return NextResponse.json({ ok: true });
  }

  if (action === "mark-active") {
    const { id } = body;
    if (id) markActive(Number(id));
    return NextResponse.json({ ok: true });
  }

  if (action === "classify") {
    const { content: text } = body;
    if (typeof text === "string") {
      const detectedKind = classifyMemory(text);
      const detectedExpiry =
        detectedKind === "temporary" ? suggestExpiry(text) : null;
      return NextResponse.json({
        kind: detectedKind,
        expires_at: detectedExpiry,
      });
    }
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  // ── Default: add memory ──
  const { content, kind, expires_at } = body;
  if (typeof content === "string" && content.trim()) {
    const detectedKind =
      kind === "temporary" || kind === "fundamental"
        ? kind
        : classifyMemory(content);
    const detectedExpiry =
      detectedKind === "temporary"
        ? (expires_at ?? suggestExpiry(content))
        : null;
    const result = addMemory(content, detectedKind, detectedExpiry);
    return NextResponse.json(
      result ? { ok: true, memory: result } : { ok: false },
    );
  }

  return NextResponse.json({ ok: false }, { status: 400 });
}

export async function PATCH(req: NextRequest) {
  const { id, content, kind, expires_at } = await req.json();
  if (id && typeof content === "string" && content.trim()) {
    updateMemory(Number(id), content, kind, expires_at);
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (id) deleteMemory(id);
  return NextResponse.json({ ok: true });
}
