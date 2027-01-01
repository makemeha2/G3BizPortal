import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env as testEnv } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/config';
import { dayKey } from '../src/counter';
import worker from '../src/index';

// The HTTP side with the real test D1. Search is a fake binding, and the global
// fetch stands in for Turnstile and Claude: nothing leaves this PC.
const { DB, COUNTER } = testEnv as Env;
const SITE = 'https://g3biz.kr';
const IP = '203.0.113.7';
const QUESTION = '무엇을 만들었나요?';

const take = vi.fn(async () => 'ok' as 'ok' | 'visitor' | 'site');
const idFromName = vi.fn((name: string) => name);
const search = vi.fn(async () => ({
  chunks: [{ text: '가짜 본문', score: 0.5, item: { key: 'a.md', metadata: { title: '가짜 문서' } } }],
}));

const env = {
  ASK_ENABLED: 'true',
  ASK_MODEL: 'fake-model',
  ASK_EFFORT: 'low',
  ASK_THRESHOLD: '0.5',
  ASK_ORIGINS: SITE,
  ASK_HOSTNAMES: 'g3biz.kr',
  VISITOR_LIMIT: '2',
  SITE_LIMIT: '3',
  BANNED_WORDS: '홍길동',
  // Pasted secrets often end with a newline.
  ANTHROPIC_API_KEY: 'fake-api-key\n',
  TURNSTILE_SECRET_KEY: 'fake-turnstile-secret\n',
  DB,
  COUNTER: { idFromName, get: () => ({ take }) },
  SEARCH: { search },
} as unknown as Env;

let answerText = '';
let verdict = true;
const outside = vi.fn<typeof fetch>(async (url) =>
  String(url).includes('turnstile')
    ? Response.json({ success: verdict, action: 'ask', hostname: 'g3biz.kr' })
    : Response.json({
        stop_reason: 'end_turn',
        content: [
          { type: 'text', text: answerText, citations: [{ type: 'search_result_location', search_result_index: 0 }] },
        ],
        usage: { input_tokens: 2, output_tokens: 3 },
      }),
);

interface Options {
  method?: string;
  origin?: string | null;
  body?: string;
  headers?: Record<string, string>;
  env?: Partial<Env>;
}

const valid = JSON.stringify({ question: QUESTION, token: 'fake-token' });

async function ask(options: Options = {}) {
  const { method = 'POST', origin = SITE, body = valid, headers = { 'CF-Connecting-IP': IP } } = options;
  const request = new Request('https://ask.g3biz.kr/ask', {
    method,
    headers: { ...headers, ...(origin === null ? {} : { Origin: origin }) },
    ...(method === 'POST' ? { body } : {}),
  });
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, { ...env, ...options.env }, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const snapshot = async (res: Response) => ({
  status: res.status,
  headers: [...res.headers],
  body: await res.text(),
});

const historyRows = async () =>
  (await DB!.prepare('SELECT question, result FROM history ORDER BY rowid').all()).results;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', outside);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  answerText = '가짜 답변입니다.';
  verdict = true;
  await DB!.batch(['history', 'answers', 'meta'].map((table) => DB!.prepare(`DELETE FROM ${table}`)));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /ask', () => {
  it('answers, uncached and readable by the site, then saves the history', async () => {
    const res = await ask();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'answered', answer: answerText, sources: [{ title: '가짜 문서' }] });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Content-Type')).toContain('application/json');
    expect(await historyRows()).toEqual([{ question: QUESTION, result: 'answered' }]);
  });

  it('wires the parts to the bindings and secrets', async () => {
    await ask();
    expect(idFromName).toHaveBeenCalledWith(dayKey(new Date()));
    expect(take).toHaveBeenCalledWith(IP, { visitor: 2, site: 3 });
    const [verify, claude] = outside.mock.calls;
    expect((verify[1]!.body as URLSearchParams).get('secret')).toBe('fake-turnstile-secret');
    expect((claude[1]!.headers as Record<string, string>)['x-api-key']).toBe('fake-api-key');
  });

  it('never takes the address from X-Forwarded-For', async () => {
    await ask({ headers: { 'X-Forwarded-For': IP } });
    expect(take).toHaveBeenCalledWith('', expect.anything());
  });

  it('reuses a saved answer once the documents have a version', async () => {
    await DB!.prepare("INSERT INTO meta (name, value) VALUES ('docs_version', 'v1')").run();
    const first = await (await ask()).json();
    await expect((await ask()).json()).resolves.toEqual(first);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('stops at the real daily counter with 429', async () => {
    const real = { env: { COUNTER } };
    expect((await ask(real)).status).toBe(200);
    expect((await ask(real)).status).toBe(200);
    const res = await ask(real);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ status: 'visitor_limit' });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
  });

  it('sends a blocked answer exactly like a missing one', async () => {
    search.mockResolvedValueOnce({ chunks: [] });
    const notFound = await snapshot(await ask());
    answerText = '홍길동이 만들었습니다.';
    const blocked = await snapshot(await ask());
    expect(blocked).toEqual(notFound);
    expect(notFound).toMatchObject({ status: 200, body: '{"status":"not_found"}' });

    // The word only in a source title.
    answerText = '가짜 답변입니다.';
    search.mockResolvedValueOnce({
      chunks: [{ text: '가짜 본문', score: 0.5, item: { key: 'b.md', metadata: { title: '홍길동 소개' } } }],
    });
    expect(await snapshot(await ask())).toEqual(notFound);
    expect((await historyRows()).map((row) => row.result)).toEqual(['not_found', 'blocked', 'blocked']);
  });

  it.each([
    [403, 'check_failed', () => (verdict = false)],
    [429, 'visitor_limit', () => take.mockResolvedValueOnce('visitor')],
    [503, 'unavailable', () => take.mockResolvedValueOnce('site')],
    [503, 'unavailable', () => search.mockRejectedValueOnce(new Error('fake'))],
  ])('answers %i %s with CORS', async (status, result, arrange) => {
    arrange();
    const res = await ask();
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ status: result });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('accepts 1 and 300 characters, trimmed, and a 2048 character token', async () => {
    for (const question of ['a', '가'.repeat(300), `  ${'가'.repeat(300)}\n`]) {
      const res = await ask({ body: JSON.stringify({ question, token: 't'.repeat(2048) }) });
      expect(res.status).toBe(200);
    }
    expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ query: '가'.repeat(300) }));
  });

  it('accepts the longest input even when fully escaped', async () => {
    const body = `{"question":"${'\\uac00'.repeat(300)}","token":"${'t'.repeat(2048)}"}`;
    expect((await ask({ body })).status).toBe(200);
  });

  const json = (value: unknown) => JSON.stringify(value);
  it.each([
    ['an empty question', json({ question: '', token: 't' })],
    ['a blank question', json({ question: '  \n ', token: 't' })],
    ['301 characters', json({ question: '가'.repeat(301), token: 't' })],
    ['a question that is not text', json({ question: ['a'], token: 't' })],
    ['no question', json({ token: 't' })],
    ['an empty token', json({ question: 'a', token: '' })],
    ['a long token', json({ question: 'a', token: 't'.repeat(2049) })],
    ['no token', json({ question: 'a' })],
    ['broken JSON', '{"question":'],
    ['null', 'null'],
    ['an array', '[]'],
    ['a huge body', json({ question: 'a', token: 't', padding: 'x'.repeat(10_000) })],
  ])('rejects %s with a fixed 400 and calls no part', async (_name, body) => {
    const res = await ask({ body });
    expect(res.status).toBe(400);
    expect(await res.text()).toBe('{"status":"bad_request"}');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(outside).not.toHaveBeenCalled();
    expect(take).not.toHaveBeenCalled();
  });

  it('refuses another origin, or none, without CORS and before reading anything', async () => {
    for (const origin of ['https://evil.com', null]) {
      for (const over of [{}, { ASK_ENABLED: 'false' }]) {
        const res = await ask({ origin, env: over });
        expect(res.status).toBe(403);
        expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
        expect(res.headers.get('Cache-Control')).toBe('no-store');
      }
    }
    expect(outside).not.toHaveBeenCalled();
  });

  it.each([
    ['switched off', { ASK_ENABLED: 'false' }],
    ['incompletely configured', { BANNED_WORDS: '' }],
    ['without the counter', { COUNTER: undefined }],
    ['without the database', { DB: undefined }],
    ['without search', { SEARCH: undefined }],
  ])('is unavailable when %s, calls nothing, and /status says off', async (_name, over) => {
    // Even bad input is not looked at.
    const res = await ask({ env: over, body: 'x' });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'unavailable' });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    for (const part of [outside, take, search]) expect(part).not.toHaveBeenCalled();

    const status = await worker.fetch(
      new Request('https://ask.g3biz.kr/status'),
      { ...env, ...over },
      createExecutionContext(),
    );
    expect(await status.json()).toEqual({ on: false });
  });

  it('allows only POST', async () => {
    const res = await ask({ method: 'GET' });
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('POST, OPTIONS');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});
