import { NextRequest, NextResponse } from "next/server";
import { getActiveProvider } from "@/lib/ai/providers";

const PROMPTS: Record<string, string> = {
  rephrase:
    "Rephrase the following text using different words while keeping the exact same meaning. IMPORTANT: respond in the exact same language as the input — do not translate. Return only the rephrased text, nothing else:",
  clean:
    "Clean up the following text: fix grammar, spelling, and make it flow better. IMPORTANT: respond in the exact same language as the input — do not translate. Return only the cleaned text, nothing else:",
  shorten:
    "Shorten the following text to its most essential meaning. IMPORTANT: respond in the exact same language as the input — do not translate. Return only the shortened text, nothing else:",
};

export async function POST(req: NextRequest) {
  try {
    const { text, action } = await req.json();
    if (!text || !action || !PROMPTS[action]) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    const provider = getActiveProvider();
    const result = await provider.chatComplete([
      { role: "user", content: `${PROMPTS[action]}\n\n${text}` },
    ]);
    return NextResponse.json({ result: result.trim() });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
