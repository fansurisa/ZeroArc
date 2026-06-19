import { NextRequest, NextResponse } from "next/server";
import { getActiveProvider } from "@/lib/ai/providers";

const LENGTH_HINT: Record<string, string> = {
  short: "Keep it very brief: 1-2 sentences.",
  medium: "Keep it to a short paragraph (about 3-5 sentences).",
  long: "Write 2-3 short paragraphs.",
};

export async function POST(req: NextRequest) {
  try {
    const { prompt, length = "medium" } = await req.json();
    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const hint = LENGTH_HINT[length] ?? LENGTH_HINT.medium;
    const system =
      `You generate ideas and content for a personal daily note. ${hint} ` +
      `IMPORTANT: respond in the exact same language as the user's prompt — do not translate. ` +
      `Return only the idea text itself, with no preamble, labels, headings, or surrounding quotation marks.`;

    const provider = getActiveProvider();
    const result = await provider.chatComplete([
      { role: "system", content: system },
      { role: "user", content: prompt },
    ]);

    return NextResponse.json({ result });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
