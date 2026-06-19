import { NextRequest, NextResponse } from "next/server";
import { saveAttachment } from "@/lib/daily-notes-fs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Accepts a base64 image data URL and writes it to the vault's attachments
// folder. Returns the file name + the URL the editor uses to render it.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.dataUrl !== "string") {
    return NextResponse.json({ error: "dataUrl required" }, { status: 400 });
  }
  try {
    const name = saveAttachment(
      typeof body.date === "string" ? body.date : "",
      body.dataUrl,
    );
    return NextResponse.json({
      name,
      url: `/api/daily-notes/attachment/${encodeURIComponent(name)}`,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "save failed" },
      { status: 500 },
    );
  }
}
