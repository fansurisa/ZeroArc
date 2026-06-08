import { NextRequest, NextResponse } from "next/server";
import { getSetting, setSetting } from "@/lib/db";
import { DEFAULT_MODEL } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const key = getSetting("deepseek_api_key") || "";
  return NextResponse.json({
    // Never send the full key to the browser — just whether it's set + a hint.
    hasApiKey: key.length > 0,
    apiKeyHint: key ? `${key.slice(0, 3)}••••${key.slice(-4)}` : "",
    defaultModel: getSetting("default_model") || DEFAULT_MODEL,
    systemPrompt: getSetting("system_prompt") || "",
    displayName: getSetting("display_name") || "",
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json();

  // Only overwrite the key if a new non-empty one was actually provided.
  if (typeof body.apiKey === "string" && body.apiKey.trim()) {
    setSetting("deepseek_api_key", body.apiKey.trim());
  }
  if (typeof body.defaultModel === "string")
    setSetting("default_model", body.defaultModel);
  if (typeof body.systemPrompt === "string")
    setSetting("system_prompt", body.systemPrompt);
  if (typeof body.displayName === "string")
    setSetting("display_name", body.displayName);

  return NextResponse.json({ ok: true });
}
