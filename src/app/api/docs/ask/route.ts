import { NextRequest, NextResponse } from "next/server";
import { searchChunks } from "@/lib/rag";
import type { ChatMessage } from "@/lib/ai/providers";
import { getActiveProvider } from "@/lib/ai/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const { question, documentId } = await req.json();
  const q = String(question || "").trim();
  if (!q)
    return NextResponse.json({ error: "Empty question." }, { status: 400 });

  const hits = searchChunks(q, documentId ? Number(documentId) : undefined, 5);

  if (hits.length === 0) {
    return NextResponse.json({
      answer:
        "I couldn't find anything relevant in your documents. Try rephrasing, or upload a document that covers this.",
      sources: [],
    });
  }

  // Build a numbered context block the model can cite from.
  const context = hits
    .map((h, i) => {
      const where = h.page != null ? `${h.filename}, p.${h.page}` : h.filename;
      return `[Source ${i + 1}: ${where}]\n${h.content}`;
    })
    .join("\n\n---\n\n");

  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "You answer questions using ONLY the provided sources from the user's documents. " +
        "Cite the sources you use inline like [Source 1]. " +
        "If the answer is not contained in the sources, say you could not find it in the documents. " +
        "Be concise and accurate.",
    },
    {
      role: "user",
      content: `Sources:\n\n${context}\n\n---\n\nQuestion: ${q}`,
    },
  ];

  let answer = "";
  try {
    const provider = getActiveProvider();
    answer = await provider.chatComplete(messages);
  } catch (e: any) {
    const msg =
      e?.message === "NO_API_KEY"
        ? "No API key saved. Open Settings first."
        : String(e?.message || e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const sources = hits.map((h, i) => ({
    n: i + 1,
    documentId: h.document_id,
    filename: h.filename,
    page: h.page,
    stored_path: h.stored_path,
    snippet: h.content.length > 320 ? h.content.slice(0, 320) + "…" : h.content,
  }));

  return NextResponse.json({ answer, sources });
}
