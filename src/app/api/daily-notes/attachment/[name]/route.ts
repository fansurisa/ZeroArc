import { NextRequest, NextResponse } from "next/server";
import { readAttachment } from "@/lib/daily-notes-fs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { name: string } },
) {
  const file = readAttachment(decodeURIComponent(params.name));
  if (!file) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  return new NextResponse(file.buf as unknown as BodyInit, {
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
