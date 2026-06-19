import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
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
  findDuplicateGroups,
  findSimilarMemory,
  isLowValueMemory,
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
      updated_at: m.updated_at ?? null,
      merged_into_id: m.merged_into_id ?? null,
      confidence: m.confidence ?? null,
      source: m.source ?? null,
      review_reason: m.review_reason ?? null,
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

  if (action === "cleanup") {
    const { confirmedIds, archiveIds } = body;
    if (confirmedIds && Array.isArray(confirmedIds)) {
      // Merge duplicates: keep confirmedId, archive the rest
      const keepId = Number(confirmedIds[0]);
      for (let i = 1; i < confirmedIds.length; i++) {
        const dupId = Number(confirmedIds[i]);
        if (dupId === keepId) continue;
        db.prepare(
          "UPDATE memories SET status = 'expired', merged_into_id = ?, updated_at = ? WHERE id = ?",
        ).run(keepId, Date.now(), dupId);
      }
      return NextResponse.json({ ok: true });
    }
    if (archiveIds && Array.isArray(archiveIds)) {
      for (const id of archiveIds) {
        db.prepare(
          "UPDATE memories SET status = 'expired', updated_at = ? WHERE id = ?",
        ).run(Date.now(), Number(id));
      }
      return NextResponse.json({ ok: true });
    }
    // No action: just return duplicate groups for review
    const groups = findDuplicateGroups();
    return NextResponse.json({ groups });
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
  const { content, kind, expires_at, source } = body;
  if (typeof content === "string" && content.trim()) {
    const clean = content.trim();

    if (isLowValueMemory(clean)) {
      return NextResponse.json({ ok: false, reason: "low-value" });
    }

    const duplicate = findSimilarMemory(
      clean,
      getMemories({ status: "active-only" }),
    );
    if (duplicate) {
      return NextResponse.json({
        ok: false,
        reason: "duplicate",
        memory: duplicate,
      });
    }

    const detectedKind =
      kind === "temporary" || kind === "fundamental"
        ? kind
        : classifyMemory(clean);
    const detectedExpiry =
      detectedKind === "temporary"
        ? (expires_at ?? suggestExpiry(clean))
        : null;
    const result = addMemory(
      clean,
      detectedKind,
      detectedExpiry,
      typeof source === "string" ? source : "manual",
    );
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
