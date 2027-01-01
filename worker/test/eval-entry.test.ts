import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/eval-entry';
import type { EvalReply } from '../src/eval-types';

// A fake search and a stubbed fetch: nothing real is called.

afterEach(() => vi.unstubAllGlobals());

const TOKEN = 'fake-eval-token';

const search = (chunks: unknown[]) => ({ search: async () => ({ chunks }) }) as unknown as AiSearchInstance;
const CHUNK = { text: '가짜 본문', score: 0.4, item: { key: 'a.md', metadata: { title: '가짜 문서' } } };

const env = (chunks: unknown[] = [CHUNK]) => ({
  SEARCH: search(chunks),
  ANTHROPIC_API_KEY: 'fake-key',
  BANNED_WORDS: '가짜회사',
  EVAL_TOKEN: TOKEN,
});

function claude(text: string, stop_reason = 'end_turn', cited = true) {
  const citations = cited ? [{ type: 'search_result_location', search_result_index: 0 }] : [];
  vi.stubGlobal('fetch', async () =>
    Response.json({
      stop_reason,
      content: [{ type: 'text', text, citations }],
      usage: { input_tokens: 10, output_tokens: 5 },
    }),
  );
}

const post = async (settings = env()): Promise<EvalReply> => {
  const body = JSON.stringify({ question: '홍길동?', model: 'fake-model', effort: 'low', threshold: 0 });
  const request = new Request('http://localhost/', { method: 'POST', headers: { 'x-eval-token': TOKEN }, body });
  return (await worker.fetch(request, settings)).json();
};

describe('eval-entry', () => {
  it.each([
    ['no token', undefined, TOKEN],
    ['a wrong token', 'x', TOKEN],
    ['no token set', '', ''],
  ])('is not there with %s', async (_name, sent, set) => {
    const headers: Record<string, string> = sent === undefined ? {} : { 'x-eval-token': sent };
    const response = await worker.fetch(new Request('http://localhost/', { headers }), { ...env(), EVAL_TOKEN: set });
    expect(response.status).toBe(404);
  });

  it('will not answer without banned words', async () => {
    const request = new Request('http://localhost/', { headers: { 'x-eval-token': TOKEN } });
    expect((await worker.fetch(request, { ...env(), BANNED_WORDS: '' })).status).toBe(500);
    expect((await worker.fetch(request, env())).status).toBe(200);
  });

  it('returns the answer with what led to it', async () => {
    claude('가짜 답변입니다.');
    expect(await post()).toMatchObject({
      status: 'answered',
      result: 'answered',
      answer: '가짜 답변입니다.',
      draft: '가짜 답변입니다.',
      sources: [{ title: '가짜 문서' }],
      chunks: [{ title: '가짜 문서', score: 0.4 }],
      tokens: { input: 10, output: 5 },
    });
  });

  it('keeps the draft of a blocked answer', async () => {
    claude('가짜회사에서 일했습니다.');
    expect(await post()).toMatchObject({
      status: 'not_found',
      result: 'blocked',
      answer: null,
      draft: '가짜회사에서 일했습니다.',
      sources: [{ title: '가짜 문서' }],
    });
  });

  it('blocks a banned word in the source address', async () => {
    claude('가짜 답변입니다.');
    const url = `https://g3biz.kr/${encodeURIComponent('가짜회사')}`;
    const chunk = { ...CHUNK, item: { key: 'a.md', metadata: { title: '가짜 문서', url } } };
    expect(await post(env([chunk]))).toMatchObject({ status: 'not_found', result: 'blocked', sources: [{ url }] });
  });

  it('keeps the draft of an answer without a source', async () => {
    claude('근거 없는 말', 'end_turn', false);
    expect(await post()).toMatchObject({ status: 'not_found', result: 'not_found', draft: '근거 없는 말' });
  });

  it('records the kind of a failure', async () => {
    claude('잘린 말', 'max_tokens');
    expect(await post()).toMatchObject({
      status: 'unavailable',
      result: 'error',
      failure: 'ClaudeError max_tokens',
      draft: '잘린 말',
      tokens: { input: 10, output: 5 },
    });
  });
});
