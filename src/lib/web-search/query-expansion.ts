/**
 * Query Expansion for Web Search
 *
 * Uses the AI provider (DeepSeek) to generate expanded search queries
 * when the original query contains short acronyms or is too specific.
 * Runs server-side only — API keys never leave the server.
 */

import type { ChatMessage } from "@/lib/ai/providers";
import { getActiveProvider } from "@/lib/ai/providers";

/**
 * Detect if a query likely contains an acronym that needs expansion.
 * Looks for short uppercase words (2-5 chars) combined with country/context.
 */
export function needsQueryExpansion(query: string): boolean {
  const stopWords = new Set([
    "what",
    "with",
    "from",
    "about",
    "latest",
    "news",
    "update",
    "yang",
    "dan",
    "atau",
    "ini",
    "itu",
    "apa",
  ]);
  const words = query.trim().split(/\s+/);
  // Check for short acronym-like words (2-5 letters). Users often type
  // acronyms lowercase in chat, so normalize before checking.
  const hasAcronym = words.some((word) => {
    const cleaned = word.replace(/[^a-z]/gi, "");
    return (
      /^[a-z]{2,5}$/i.test(cleaned) &&
      !stopWords.has(cleaned.toLowerCase()) &&
      !/^(in|on|of|to|up|is|di|ke)$/i.test(cleaned)
    );
  });
  // Check for country/context words that suggest regional query
  const hasContext =
    /\b(indonesia|indonesian|usa|uk|china|japan|europe|asia|africa|australia|canada|mexico|brazil|india|korea|singapore|malaysia|thailand|vietnam|philippines)\b/i.test(
      query,
    );
  // Check for temporal/news context that suggests current events
  const isNewsQuery =
    /\b(what'?s\s+up|latest|news|current|recent|terbaru|update|breaking|happening|ongoing|now|today|sekarang|isu)\b/i.test(
      query,
    );

  return hasAcronym && (hasContext || isNewsQuery);
}

/**
 * Generate expanded search queries using the AI provider.
 * Returns 3-5 safer, more specific queries.
 */
export async function expandQueryWithAI(
  originalQuery: string,
): Promise<string[]> {
  const provider = getActiveProvider();

  const systemPrompt = `You are a search query expansion expert. Given a user's short query that may contain acronyms, generate 3-5 expanded search queries that are more likely to return relevant results.

Rules:
- If the query contains a known acronym (like MBG, PKH, BPJS, etc.) in a country context, expand it to its likely full form.
- For Indonesian context: MBG → "Makan Bergizi Gratis", PKH → "Program Keluarga Harapan", BPJS → "Badan Penyelenggara Jaminan Sosial", etc.
- Keep queries natural and search-engine friendly.
- Return ONLY a JSON array of strings, no explanation.
- Maximum 5 queries.
- Include the original query as the first option if it seems reasonable.`;

  const userPrompt = `Original query: "${originalQuery}"

Generate 3-5 expanded search queries as a JSON array.`;

  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];

  try {
    const result = await provider.chatComplete(messages);
    const text = result.trim();

    // Try to parse JSON array from the response
    let queries: string[] = [];
    try {
      // Find JSON array in response
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        queries = JSON.parse(jsonMatch[0]);
      }
    } catch {
      // If JSON parsing fails, try to extract lines
      queries = text
        .split("\n")
        .map((l) => l.replace(/^[-*\d.]\s*/, "").trim())
        .filter(
          (l) => l.length > 0 && !l.startsWith("{") && !l.startsWith("["),
        );
    }

    // Validate and deduplicate
    const uniqueQueries = [
      ...new Set(queries.map((q) => q.trim()).filter((q) => q.length > 0)),
    ];
    return uniqueQueries.slice(0, 5);
  } catch (err) {
    console.warn("[query-expansion] AI expansion failed:", err);
    return [];
  }
}

/**
 * Simple fallback expansion without AI - uses known acronym mappings.
 * Used when AI provider is unavailable or fails.
 */
const ACRONYM_MAP: Record<string, Record<string, string>> = {
  indonesia: {
    MBG: "Makan Bergizi Gratis",
    PKH: "Program Keluarga Harapan",
    BPJS: "Badan Penyelenggara Jaminan Sosial",
    KIP: "Kartu Indonesia Pintar",
    KIS: "Kartu Indonesia Sehat",
    BANSOS: "Bantuan Sosial",
    PPKM: "Pemberlakuan Pembatasan Kegiatan Masyarakat",
    UMKM: "Usaha Mikro Kecil Menengah",
    BUMN: "Badan Usaha Milik Negara",
    BUMD: "Badan Usaha Milik Daerah",
    KPU: "Komisi Pemilihan Umum",
    MPR: "Majelis Permusyawaratan Rakyat",
    DPR: "Dewan Perwakilan Rakyat",
    DPD: "Dewan Perwakilan Daerah",
    KPK: "Komisi Pemberantasan Korupsi",
    MA: "Mahkamah Agung",
    MK: "Mahkamah Konstitusi",
  },
};

export function expandQueryLocally(query: string): string[] {
  const lower = query.toLowerCase();
  const expansions: string[] = [query];

  // Check for known country contexts
  for (const [country, acronyms] of Object.entries(ACRONYM_MAP)) {
    if (lower.includes(country)) {
      for (const [acronym, fullForm] of Object.entries(acronyms)) {
        // If query contains the acronym (case insensitive)
        if (new RegExp(`\\b${acronym}\\b`, "i").test(query)) {
          // Replace acronym with full form
          const expanded = query.replace(
            new RegExp(`\\b${acronym}\\b`, "gi"),
            fullForm,
          );
          if (expanded !== query) {
            expansions.push(expanded);
            // Also add just the full form + country
            expansions.push(`${fullForm} ${country}`);
            expansions.push(`${fullForm} news ${country}`);
            expansions.push(`${fullForm} latest ${country}`);
          }
        }
      }
    }
  }

  // Generic variations
  const words = query.trim().split(/\s+/);
  if (words.length <= 4) {
    // Add "news" and "latest" variations for short queries
    expansions.push(`${query} news`);
    expansions.push(`${query} latest`);
    expansions.push(`${query} update`);
  }

  // Deduplicate while preserving order
  return [...new Set(expansions)].slice(0, 5);
}

/**
 * Main entry point: get expanded queries for a search.
 * Tries AI first, falls back to local expansion.
 */
export async function getExpandedQueries(query: string): Promise<string[]> {
  if (!needsQueryExpansion(query)) {
    return [query];
  }

  // Try AI expansion first
  const aiQueries = await expandQueryWithAI(query);
  if (aiQueries.length > 0) {
    return aiQueries;
  }

  // Fall back to local expansion
  return expandQueryLocally(query);
}
