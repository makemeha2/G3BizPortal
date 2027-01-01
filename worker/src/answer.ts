import { isAllowedLink, type AskSource } from '../../src/data/ask';
import { ClaudeError, type CallClaude, type ClaudeMessage } from './claude';
import type { Config } from './config';
import { PROMPT } from './prompt';
import type { Chunk } from './search';

export type Draft = { kind: 'answer'; answer: string; sources: AskSource[] } | { kind: 'none' };

/** The documents as search results, then the visitor's question on its own. */
const requestBody = (c: Config, question: string, chunks: Chunk[]) => ({
  model: c.model,
  max_tokens: 3000,
  system: PROMPT,
  output_config: { effort: c.effort },
  messages: [
    {
      role: 'user',
      content: [
        // One block for each chunk, in order: citations point back by position.
        ...chunks.map((chunk, i) => ({
          type: 'search_result',
          source: `doc-${i + 1}`,
          title: chunk.title,
          content: [{ type: 'text', text: chunk.text }],
          citations: { enabled: true },
        })),
        { type: 'text', text: `방문자의 질문:\n${question}` },
      ],
    },
  ],
});

/** The cited documents in the order they first appear, each only once. */
function citedSources(content: ClaudeMessage['content'], chunks: Chunk[]): AskSource[] {
  const sources = new Map<string, AskSource>();
  for (const block of content) {
    if (block.type !== 'text') continue;
    for (const citation of block.citations ?? []) {
      if (citation.type !== 'search_result_location') continue;
      const chunk = chunks[citation.search_result_index ?? -1];
      if (!chunk) continue;
      const { title, url } = chunk;
      const source = url && isAllowedLink(url) ? { title, url } : { title };
      // Keyed on what is shown, so the list never repeats itself.
      sources.set(JSON.stringify(source), source);
    }
  }
  return [...sources.values()];
}

/** An answer drawn from the chunks, or `none`. An answer without a source is not one. */
export async function generate(
  call: CallClaude,
  c: Config,
  question: string,
  chunks: Chunk[],
  signal: AbortSignal,
): Promise<Draft> {
  if (!chunks.length) return { kind: 'none' };

  const { stop_reason, content } = await call(requestBody(c, question, chunks), signal);
  if (stop_reason === 'refusal') return { kind: 'none' };
  // A cut or unfinished answer is an error, never shown.
  if (stop_reason !== 'end_turn') throw new ClaudeError(stop_reason);

  // Citations split sentences into blocks, so join them with nothing between.
  const answer = content
    .map((block) => (block.type === 'text' ? (block.text ?? '') : ''))
    .join('')
    .trim();
  const sources = citedSources(content, chunks);
  return answer && sources.length ? { kind: 'answer', answer, sources } : { kind: 'none' };
}
