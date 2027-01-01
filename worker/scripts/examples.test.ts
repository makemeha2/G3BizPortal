import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ASK_EXAMPLES } from '../../src/data/ask.ts';
import { questionKey, reuseVersion } from '../src/text.ts';
import type { Config } from '../src/config.ts';
import { run } from './examples.ts';

// Everything here is fake: temporary folders and a fake D1.

const NOW = new Date('2027-01-02T00:00:00Z');
const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'ask-examples-'));
  folders.push(dir);
  mkdirSync(join(dir, 'results'));
  writeFileSync(join(dir, '.env'), 'CLOUDFLARE_API_TOKEN=fake-token\nCLOUDFLARE_ACCOUNT_ID=fake-account\n');
  writeFileSync(join(dir, 'banned.txt'), '가짜회사\nACME\n');
  return dir;
}

const version = (docs = 'docs-1') =>
  reuseVersion(docs, { model: 'claude-sonnet-5-6', effort: 'low', banned: ['가짜회사', 'ACME'] } as Config);

interface Entry {
  question: string;
  status: string;
  answer: string | null;
  answerSources: { title: string; url?: string }[];
}

const entry = (change: Partial<Entry> = {}): Entry => ({
  question: ASK_EXAMPLES[0]!,
  status: 'answered',
  answer: '홍길동의 가짜 답변입니다.',
  answerSources: [{ title: '가짜 문서', url: 'https://g3biz.kr/' }],
  ...change,
});

async function result(dir: string, items: Entry[], change: Record<string, unknown> = {}) {
  const data = { settings: { model: 'claude-sonnet-5-6', effort: 'low', threshold: 0.25 }, reuseVersion: await version(), items, ...change };
  writeFileSync(join(dir, 'results', 'run.json'), JSON.stringify(data));
}

/** A fake D1 behind the REST API. */
function cloud(docs = 'docs-1') {
  const writes: { sql: string; params: string[] }[] = [];
  const state: { docs: string | undefined; saved: number; writes: typeof writes } = { docs, saved: 2, writes };
  const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const ok = (value: unknown) => Response.json({ success: true, result: value });
    if (url.pathname.endsWith('/d1/database')) return ok([{ uuid: 'db-id', name: 'ask-ggg' }]);
    const { sql, params } = JSON.parse(init.body as string) as { sql: string; params: string[] };
    let results: unknown[] = [];
    if (sql.startsWith('SELECT value')) results = state.docs === undefined ? [] : [{ value: state.docs }];
    else if (sql.startsWith('SELECT COUNT')) results = [{ n: state.saved }];
    else writes.push({ sql, params });
    return ok([{ success: true, results }]);
  };
  return { state, fetch: fetch as typeof globalThis.fetch };
}

async function examples(argv: string[], dir: string, d1 = cloud(), answers: (string | null)[] = []) {
  const lines: string[] = [];
  const questions: string[] = [];
  const code = await run(argv, {
    env: { ASK_PRIVATE_DIR: dir },
    fetch: d1.fetch,
    out: (line) => lines.push(line),
    ask: async (question) => {
      questions.push(question);
      return answers.length ? answers.shift()! : 'y';
    },
    now: () => NOW,
    sleep: async () => {},
  });
  return { code, text: lines.join('\n'), questions, writes: d1.state.writes };
}

const refused = async (items: Entry[], change: Record<string, unknown> = {}, d1 = cloud()) => {
  const dir = folder();
  await result(dir, items, change);
  const run = await examples(['approve', 'run.json'], dir, d1);
  expect(run.code).toBe(1);
  expect(run.writes).toEqual([]);
  expect(run.questions).toEqual([]);
  return run.text;
};

describe('examples approve', () => {
  it('saves the approved answers as examples in one statement', async () => {
    const dir = folder();
    await result(dir, [entry(), entry({ question: ASK_EXAMPLES[1]! })]);
    const run = await examples(['approve', 'run.json'], dir);
    expect(run.code).toBe(0);
    expect(run.text).toContain('홍길동의 가짜 답변입니다.');
    expect(run.text).toContain('https://g3biz.kr/');
    expect(run.text).toContain('기준 점수 0.25');
    expect(run.text).toContain('ASK_THRESHOLD');
    expect(run.questions).toHaveLength(2);
    expect(run.writes).toHaveLength(1);
    const { sql, params } = run.writes[0]!;
    expect(sql).toContain("'example'");
    expect(sql).toContain("kind = 'example'");
    expect(params.slice(0, 6)).toEqual([
      questionKey(ASK_EXAMPLES[0]!),
      await version(),
      ASK_EXAMPLES[0],
      '홍길동의 가짜 답변입니다.',
      JSON.stringify(entry().answerSources),
      NOW.toISOString(),
    ]);
    expect(params).toHaveLength(12);
  });

  it('accepts the path the eval command prints, and a full one', async () => {
    const dir = folder();
    await result(dir, [entry()]);
    for (const path of ['results/run.json', join(dir, 'results', 'run.json')]) {
      expect((await examples(['approve', path], dir)).code).toBe(0);
    }
  });

  it('takes what an unfinished run holds', async () => {
    const dir = folder();
    await result(dir, [entry({ question: ASK_EXAMPLES[2]! })], { complete: false });
    const run = await examples(['approve', 'run.json'], dir);
    expect(run.code).toBe(0);
    expect(run.writes[0]!.params).toHaveLength(6);
  });

  it('saves only the answers the operator accepted', async () => {
    const dir = folder();
    await result(dir, [entry(), entry({ question: ASK_EXAMPLES[1]! })]);
    const run = await examples(['approve', 'run.json'], dir, cloud(), ['n', 'y']);
    expect(run.code).toBe(0);
    expect(run.writes[0]!.params[2]).toBe(ASK_EXAMPLES[1]);
    expect(run.writes[0]!.params).toHaveLength(6);
  });

  it('saves nothing without a terminal', async () => {
    const dir = folder();
    await result(dir, [entry()]);
    const run = await examples(['approve', 'run.json'], dir, cloud(), [null]);
    expect(run.code).toBe(1);
    expect(run.writes).toEqual([]);
  });

  it('refuses a question that is not an example, and saves nothing else', async () => {
    const text = await refused([entry(), entry({ question: '홍길동은 누구인가요?' })]);
    expect(text).toContain('예시 질문이 아닙니다');
  });

  it.each([
    ['an unanswered one', { status: 'not_found', answer: null }],
    ['one without a source', { answerSources: [] }],
    ['a source address that is not allowed', { answerSources: [{ title: '가짜', url: 'https://example.com/' }] }],
    ['a banned word in the answer', { answer: '가짜 회사에서 일했습니다.' }],
    ['a banned word in a source title', { answerSources: [{ title: 'ACME 문서' }] }],
    ['a banned word in a source address', { answerSources: [{ title: '문서', url: 'https://g3biz.kr/acme' }] }],
    [
      'an encoded banned word in a source address',
      { answerSources: [{ title: '문서', url: `https://g3biz.kr/100%/${encodeURIComponent('가짜회사')}` }] },
    ],
  ])('refuses %s without showing the banned word', async (_name, change) => {
    const text = await refused([entry(change)]);
    expect(text).not.toMatch(/가짜\s?회사|ACME/i);
  });

  it.each([
    ['the documents changed', 'docs-2'],
    ['there are no documents yet', undefined],
    ['an upload is unfinished', 'pending:abc'],
  ])('refuses when %s', async (_name, docs) => {
    const d1 = cloud();
    d1.state.docs = docs;
    await refused([entry()], {}, d1);
  });

  it('refuses a result that recorded another version', async () => {
    await refused([entry()], { reuseVersion: '' });
  });

  it('refuses a file outside the results folder', async () => {
    const dir = folder();
    await result(dir, [entry()]);
    writeFileSync(join(dir, 'outside.json'), '{}');
    for (const path of [join(dir, 'outside.json'), '../outside.json', 'results/../outside.json']) {
      const run = await examples(['approve', path], dir);
      expect(run.code).toBe(1);
      expect(run.text).toContain('results');
      expect(run.text).not.toContain(dir);
    }
  });
});

describe('examples delete', () => {
  it('deletes every saved answer of the normalized question after asking', async () => {
    const run = await examples(['delete', 'OrderFit은 왜 만들었나요'], folder());
    expect(run.code).toBe(0);
    expect(run.text).toContain('2개');
    expect(run.writes).toEqual([{ sql: 'DELETE FROM answers WHERE key = ?', params: ['orderfit은왜만들었나요'] }]);
  });

  it('keeps the answers of a question that differs by a symbol', async () => {
    const run = await examples(['delete', 'C# 경험이 있나요?'], folder());
    expect(run.writes[0]!.params).toEqual(['c#경험이있나요']);
  });

  it('keeps them when the operator says no', async () => {
    const run = await examples(['delete', 'OrderFit은 왜 만들었나요'], folder(), cloud(), ['']);
    expect(run.code).toBe(1);
    expect(run.writes).toEqual([]);
  });

  it('asks nothing when there is none', async () => {
    const d1 = cloud();
    d1.state.saved = 0;
    const run = await examples(['delete', '없는 질문'], folder(), d1);
    expect(run.code).toBe(0);
    expect(run.questions).toEqual([]);
    expect(run.writes).toEqual([]);
  });

  it('refuses a question with nothing to match', async () => {
    const run = await examples(['delete', '??'], folder());
    expect(run.code).toBe(1);
    expect(run.writes).toEqual([]);
  });
});
