import { isAllowedLink } from '../../src/data/ask';

export interface Chunk {
  text: string;
  score: number;
  title: string;
  url?: string;
}

const MAX_CHUNKS = 8;
const MAX_TOKENS = 6000;

/**
 * A rough token count that leans high: 0.5 for an ASCII character, about twice
 * what English usually takes, and 1.5 for any other (Hangul, Hanja, symbols).
 */
function estimateTokens(text: string): number {
  let tokens = 0;
  for (const char of text) tokens += char.codePointAt(0)! < 128 ? 0.5 : 1.5;
  return tokens;
}

const readString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * The best matching pieces of the documents, best first. The stored file name
 * (`item.key`) stays here.
 */
export async function searchDocs(search: AiSearchInstance, question: string, threshold: number): Promise<Chunk[]> {
  const found = await search.search({
    query: question,
    ai_search_options: {
      // Reusing answers for merely similar questions is not allowed.
      cache: { enabled: false },
      query_rewrite: { enabled: false },
      reranking: { enabled: false },
      // The threshold applies to the semantic score. The returned score is a
      // fused rank, so it is not compared with the threshold again.
      retrieval: {
        retrieval_type: 'hybrid',
        keyword_match_mode: 'or',
        match_threshold: threshold,
        max_num_results: MAX_CHUNKS,
      },
    },
  });

  const chunks = found.chunks
    .filter((chunk) => chunk.text.trim())
    .slice(0, MAX_CHUNKS)
    .map(({ text, score, item }): Chunk => {
      const title = readString(item.metadata?.title) || '문서';
      const url = readString(item.metadata?.url);
      return { text, score, title, ...(isAllowedLink(url) ? { url } : {}) };
    });

  // Drop from the end until the total fits; the best chunk always stays.
  let total = chunks.reduce((sum, chunk) => sum + estimateTokens(chunk.text), 0);
  while (total > MAX_TOKENS && chunks.length > 1) total -= estimateTokens(chunks.pop()!.text);
  return chunks;
}
