import { NextRequest, NextResponse } from "next/server";
import {
  getMemories,
  deleteMemory,
  addMemory,
  updateMemory,
} from "@/lib/memory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getMemories());
}

export async function POST(req: NextRequest) {
  const { content } = await req.json();
  if (typeof content === "string" && content.trim()) addMemory(content);
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest) {
  const { id, content } = await req.json();
  if (id && typeof content === "string" && content.trim())
    updateMemory(Number(id), content);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (id) deleteMemory(id);
  return NextResponse.json({ ok: true });
}
