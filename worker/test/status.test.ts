import { createExecutionContext } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/config';
import worker from '../src/index';

const env: Env = {
  // /status only asks whether the bindings are there.
  COUNTER: {} as Env['COUNTER'],
  DB: {} as D1Database,
  SEARCH: {} as AiSearchInstance,
  ASK_ENABLED: 'true',
  ASK_MODEL: 'fake-model',
  ASK_EFFORT: 'low',
  ASK_THRESHOLD: '0.5',
  ASK_ORIGINS: 'https://g3biz.kr',
  ASK_HOSTNAMES: 'g3biz.kr',
  VISITOR_LIMIT: '2',
  SITE_LIMIT: '3',
  BANNED_WORDS: '홍길동',
  ANTHROPIC_API_KEY: 'fake-api-key',
  TURNSTILE_SECRET_KEY: 'fake-turnstile-secret',
};

const call = (path: string, init: RequestInit = {}, overrides: Partial<Env> = {}) =>
  worker.fetch(new Request(`https://ask.g3biz.kr${path}`, init), { ...env, ...overrides }, createExecutionContext());
const from = (origin: string) => ({ headers: { Origin: origin } });

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('GET /status', () => {
  it('says on, cached for a minute, readable by the site', async () => {
    const res = await call('/status', from('https://g3biz.kr'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ on: true });
    expect(res.headers.get('Cache-Control')).toBe('max-age=60');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://g3biz.kr');
    expect(res.headers.get('Vary')).toBe('Origin');
  });

  it('says off when switched off', async () => {
    const res = await call('/status', {}, { ASK_ENABLED: 'false' });
    expect(await res.json()).toEqual({ on: false });
  });

  it('says off, still with CORS, when the config is incomplete', async () => {
    for (const overrides of [{ BANNED_WORDS: '' }, { VISITOR_LIMIT: 'two' }]) {
      const res = await call('/status', from('https://g3biz.kr'), overrides);
      expect(await res.json()).toEqual({ on: false });
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://g3biz.kr');
    }
  });

  it('gives other origins no CORS header', async () => {
    for (const origin of ['https://evil.com', 'https://g3biz.kr.evil.com', 'null']) {
      const res = await call('/status', from(origin));
      expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
      expect(res.headers.get('Vary')).toBe('Origin');
    }
  });
});

describe('the log of an incomplete setup', () => {
  const broken: Partial<Env> = {
    ASK_EFFORT: 'wrong-effort-value',
    ASK_THRESHOLD: 'wrong-threshold-value',
    VISITOR_LIMIT: 'wrong-limit-value',
    TURNSTILE_SECRET_KEY: undefined,
    SEARCH: undefined,
  };
  const NAMES = 'ASK_EFFORT, ASK_THRESHOLD, VISITOR_LIMIT, TURNSTILE_SECRET_KEY, SEARCH';
  const post = { method: 'POST', body: 'x', ...from('https://g3biz.kr') };

  it.each([
    ['/status', {}],
    ['/ask', post],
  ])('names what is wrong once for %s, and never a value', async (path, init) => {
    const others = (['log', 'info', 'warn', 'debug'] as const).map((method) => vi.spyOn(console, method));
    await call(path, init, broken);
    // The whole output, so no value, right or wrong, can be in it.
    expect(logged.mock.calls).toEqual([[`ask: missing or invalid: ${NAMES}`]]);
    for (const other of others) expect(other).not.toHaveBeenCalled();
  });

  it('is not written when asking is off, when all is well, or for other requests', async () => {
    await call('/status', {}, { ...broken, ASK_ENABLED: 'false' });
    await call('/status');
    await call('/other', {}, broken);
    await call('/ask', { method: 'OPTIONS' }, broken);
    expect(logged).not.toHaveBeenCalled();
  });
});

describe('OPTIONS', () => {
  it('answers the preflight for an allowed origin', async () => {
    const res = await call('/ask', { method: 'OPTIONS', ...from('https://g3biz.kr') });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://g3biz.kr');
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, POST, OPTIONS');
    expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
    expect(res.headers.get('Vary')).toBe('Origin');
  });

  it('allows nothing to another origin', async () => {
    const res = await call('/ask', { method: 'OPTIONS', ...from('https://evil.com') });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('other requests', () => {
  it('are not found', async () => {
    expect((await call('/')).status).toBe(404);
    expect((await call('/status', { method: 'POST' })).status).toBe(404);
  });
});
