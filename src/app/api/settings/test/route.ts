import { NextResponse } from 'next/server';
import { deepseekChat } from '@/lib/deepseek';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Quick health check: send a tiny prompt to DeepSeek and confirm it answers.
export async function POST() {
  try {
    const res = await deepseekChat({
      messages: [{ role: 'user', content: 'Reply with just the word: OK' }],
      stream: false,
    });
    if (!res.ok) {
      const text = await res.text();
      return NextResponse.json(
        { ok: false, error: `DeepSeek returned ${res.status}. ${text.slice(0, 200)}` },
        { status: 200 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    const msg = e?.message === 'NO_API_KEY' ? 'No API key saved yet.' : String(e?.message || e);
    return NextResponse.json({ ok: false, error: msg }, { status: 200 });
  }
}
