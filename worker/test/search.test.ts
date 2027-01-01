import { describe, expect, it, vi } from 'vitest';
import { searchDocs } from '../src/search';

// A fake AI Search: no test reaches the real one.
type Raw = { text: string; score?: number; key?: string; metadata?: Record<string, unknown> };

const raw = (text: string, extra: Partial<Raw> = {}): Raw => ({
  text,
  metadata: { title: '가짜 문서', kind: 'blog', url: 'https://g3biz.kr/' },
  ...extra,
});

function fakeSearch(chunks: Raw[]) {
  const search = vi.fn(async (_request: AiSearchSearchRequest) => ({
    search_query: '가짜 질문',
    chunks: chunks.map((c, i) => ({
      id: `${i}`,
      type: 'text',
      score: c.score ?? 0.5,
      text: c.text,
      item: { key: c.key ?? `file-${i}.md`, metadata: c.metadata },
    })),
  }));
  return { instance: { search } as unknown as AiSearchInstance, search };
}

const texts = async (chunks: Raw[]) => (await searchDocs(fakeSearch(chunks).instance, '가짜 질문', 0.3)).map((c) => c.text);

describe('searchDocs', () => {
  it('sends the question, the threshold and the fixed options', async () => {
    const { instance, search } = fakeSearch([]);
    await expect(searchDocs(instance, '가짜 질문', 0.37)).resolves.toEqual([]);
    expect(search).toHaveBeenCalledWith({
      query: '가짜 질문',
      ai_search_options: {
        cache: { enabled: false },
        query_rewrite: { enabled: false },
        reranking: { enabled: false },
        retrieval: { retrieval_type: 'hybrid', keyword_match_mode: 'or', match_threshold: 0.37, max_num_results: 8 },
      },
    });
  });

  it('does not filter again on the fused score', async () => {
    expect(await texts([raw('가', { score: 0.01 })])).toEqual(['가']);
  });

  it('reads title and url from the metadata and never keeps the file name', async () => {
    const { instance } = fakeSearch([raw('본문', { score: 0.9, key: 'secret-file-name.md' })]);
    await expect(searchDocs(instance, '가짜 질문', 0.3)).resolves.toStrictEqual([
      { text: '본문', score: 0.9, title: '가짜 문서', url: 'https://g3biz.kr/' },
    ]);
  });

  it('fills a missing title and leaves out an empty or disallowed url', async () => {
    const { instance } = fakeSearch([
      raw('가', { metadata: undefined }),
      raw('나', { metadata: { title: '  ', url: '' } }),
      raw('다', { metadata: { title: '가짜 문서', url: 'https://example.com/' } }),
    ]);
    await expect(searchDocs(instance, '가짜 질문', 0.3)).resolves.toStrictEqual([
      { text: '가', score: 0.5, title: '문서' },
      { text: '나', score: 0.5, title: '문서' },
      { text: '다', score: 0.5, title: '가짜 문서' },
    ]);
  });

  it('passes on at most 8 of the chunks', async () => {
    const nine = Array.from({ length: 9 }, (_, i) => raw(`조각 ${i}`));
    expect(await texts(nine)).toEqual(nine.slice(0, 8).map((c) => c.text));
  });

  it('drops blank chunks', async () => {
    expect(await texts([raw('  '), raw('가')])).toEqual(['가']);
  });

  // 0.5 tokens for each ASCII character, 1.5 for any other.
  it('keeps exactly 6,000 estimated tokens', async () => {
    expect(await texts([raw('가'.repeat(2000)), raw('a'.repeat(6000))])).toHaveLength(2);
  });

  it('counts other non-ASCII characters like Hangul', async () => {
    expect(await texts([raw('漢'.repeat(4000)), raw('a')])).toHaveLength(1);
  });

  it('drops chunks from the end while over 6,000 tokens', async () => {
    const long = '가'.repeat(2500);
    expect(await texts([raw(long), raw('a'.repeat(4501)), raw('끝')])).toEqual([long]);
    // A later short chunk does not slip back in.
    expect(await texts([raw(long), raw(long), raw('끝')])).toEqual([long]);
  });

  it('keeps the first chunk even when it alone is too long', async () => {
    const huge = '가'.repeat(5000);
    expect(await texts([raw(huge), raw('끝')])).toEqual([huge]);
  });
});
