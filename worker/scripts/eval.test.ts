import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ASK_EXAMPLES } from '../../src/data/ask.ts';
import type { EvalReply } from '../src/eval-types.ts';
import { reuseVersion } from '../src/text.ts';
import { run } from './eval.ts';
import { run as examples } from './examples.ts';
import type { Start } from './wrangler-dev.ts';

// Everything here is fake: a temporary folder, a fake D1 and no wrangler.

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const question = (id: string, change: object = {}) => ({
  id,
  type: 'answerable',
  question: `홍길동의 가짜 질문 ${id}`,
  expect: '가짜 기대',
  facts: [{ fact: '가짜 사실', source: '가짜 문서' }],
  sources: ['가짜 문서'],
  ...change,
});

function folder(items: object[] = [question('q1'), question('q2')]) {
  const dir = mkdtempSync(join(tmpdir(), 'ask-eval-test-'));
  folders.push(dir);
  writeFileSync(
    join(dir, '.env'),
    'CLOUDFLARE_API_TOKEN=fake-token\nCLOUDFLARE_ACCOUNT_ID=fake-account\nANTHROPIC_API_KEY=fake-key\n',
  );
  writeFileSync(join(dir, 'banned.txt'), '가짜회사\n');
  writeFileSync(join(dir, 'eval.json'), JSON.stringify({ items }));
  return dir;
}

const reply = (change: Partial<EvalReply> = {}): EvalReply => ({
  status: 'answered',
  result: 'answered',
  answer: '가짜 답변입니다.',
  draft: '가짜 답변입니다.',
  sources: [{ title: '가짜 문서', url: 'https://g3biz.kr/' }],
  chunks: [{ title: '가짜 문서', score: 0.5 }],
  ms: 100,
  tokens: { input: 1000, output: 100 },
  ...change,
});

interface Setup {
  answers?: (string | null)[];
  docs?: string;
  worker?: (question: string) => Response;
  stop?: () => void;
}

async function evaluate(argv: string[], dir: string, { answers = ['y'], docs = 'docs-1', worker, stop }: Setup = {}) {
  const lines: string[] = [];
  const starts: Start[] = [];
  const log: string[] = [];
  let running = 0;
  let most = 0;
  const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const ok = (result: unknown) => Response.json({ success: true, result });
    if (url.pathname.endsWith('/d1/database')) return ok([{ uuid: 'db-id', name: 'ask-ggg' }]);
    if (url.pathname.endsWith('/query')) {
      log.push('version');
      return ok([{ success: true, results: docs ? [{ value: docs }] : [] }]);
    }
    expect(url.href).toBe('http://127.0.0.1:1/');
    expect(new Headers(init.headers).get('x-eval-token')).toBe(starts[0]!.secrets.EVAL_TOKEN);
    const body = JSON.parse(init.body as string) as { question: string };
    log.push('question');
    most = Math.max(most, ++running);
    await new Promise((done) => setTimeout(done, 5));
    running--;
    return worker ? worker(body.question) : Response.json(reply());
  };
  const code = await run(argv, {
    env: { ASK_PRIVATE_DIR: dir },
    fetch: fetch as typeof globalThis.fetch,
    out: (line) => lines.push(line),
    ask: async () => answers.shift() ?? null,
    now: () => new Date('2027-01-01T16:00:00Z'),
    sleep: async () => {},
    start: async (options) => {
      starts.push(options);
      return {
        url: 'http://127.0.0.1:1/',
        stop: () => {
          log.push('stop');
          stop?.();
        },
      };
    },
  });
  const text = lines.join('\n');
  expect(text).not.toContain(dir);
  expect(text).not.toMatch(/fake-|가짜회사/);
  return { code, text, starts, log, most };
}

const NAME = '20270102-010000-claude-sonnet-5-6';
const saved = (dir: string) => JSON.parse(readFileSync(join(dir, 'results', `${NAME}.json`), 'utf8'));
const model = ['--model', 'claude-sonnet-5-6'];

describe('eval', () => {
  it('asks two at a time at most, stops the Worker and saves both files', async () => {
    const dir = folder([question('q1'), question('q2'), question('q3', { type: 'not_in_docs' })]);
    const run = await evaluate(model, dir);
    expect(run.code).toBe(0);
    expect(run.most).toBe(2);
    expect(run.log).toEqual(['version', 'question', 'question', 'question', 'stop']);
    expect(run.text).toContain('$0.066');
    expect(run.starts[0]!.secrets).toMatchObject({ ANTHROPIC_API_KEY: 'fake-key', BANNED_WORDS: '가짜회사' });
    expect(run.starts[0]!.secrets.EVAL_TOKEN).toHaveLength(64);

    const data = saved(dir);
    expect(data.settings).toMatchObject({ model: 'claude-sonnet-5-6', effort: 'low', threshold: 0 });
    expect(data.reuseVersion).toBe(
      await reuseVersion('docs-1', { model: 'claude-sonnet-5-6', effort: 'low', banned: ['가짜회사'] }),
    );
    expect(data.items.map((item: { id: string }) => item.id)).toEqual(['q1', 'q2', 'q3']);
    expect(data.items[0]).toMatchObject({ expect: '가짜 기대', answer: '가짜 답변입니다.', mark: '', banned: false });
    expect(data.totals).toMatchObject({
      status: { answered: 3 },
      type: { answerable: { answered: 2 }, not_in_docs: { answered: 1 } },
      withBannedWord: 0,
      ms: { median: 100, max: 100 },
      tokens: { input: 3000, output: 300 },
    });
    expect(data.totals.cost).toBeCloseTo(0.009);
    const page = readFileSync(join(dir, 'results', `${NAME}.md`), 'utf8');
    expect(page).toContain('**기대 사실:**');
    expect(page).toContain('**판정:**');
  });

  it('goes on after a failed question and counts drafts with a banned word', async () => {
    const dir = folder();
    const blocked = reply({ status: 'not_found', result: 'blocked', answer: null, draft: '가짜 회사 초안' });
    const run = await evaluate(model, dir, {
      worker: (text) => (text.endsWith('q1') ? new Response(null, { status: 500 }) : Response.json(blocked)),
    });
    expect(run.code).toBe(0);
    const data = saved(dir);
    expect(data.items[0]).toMatchObject({ status: 'failed', failure: 'HTTP 500' });
    expect(data.items[1]).toMatchObject({ result: 'blocked', draft: '가짜 회사 초안', banned: true });
    expect(data.totals).toMatchObject({ status: { failed: 1, not_found: 1 }, withBannedWord: 1 });
    expect(run.log.at(-1)).toBe('stop');
  });

  it('counts a banned word in a source address, also an encoded one', async () => {
    const dir = folder();
    const url = (word: string) => `https://g3biz.kr/100%/${word}`;
    await evaluate(model, dir, {
      worker: (text) => {
        const word = text.endsWith('q1') ? encodeURIComponent('가짜회사') : '%zz';
        return Response.json(reply({ sources: [{ title: '가짜 문서', url: url(word) }] }));
      },
    });
    expect(saved(dir).items.map((item: { banned: boolean }) => item.banned)).toEqual([true, false]);
  });

  it('has each finished question on disk, marked incomplete, while the run goes on', async () => {
    // What an interrupted or killed run leaves behind.
    const dir = folder([question('q1'), question('q2'), question('q3')]);
    let during: { data: ReturnType<typeof saved>; page: string } | undefined;
    await evaluate(model, dir, {
      worker: (text) => {
        if (text.endsWith('q3')) {
          during = { data: saved(dir), page: readFileSync(join(dir, 'results', `${NAME}.md`), 'utf8') };
        }
        return Response.json(reply());
      },
    });
    expect(during!.data.complete).toBe(false);
    expect(during!.data.items.length).toBeGreaterThan(0);
    expect(during!.data.items.length).toBeLessThan(3);
    expect(during!.page).toContain('끝나지 않은 평가');
    expect(saved(dir)).toMatchObject({ complete: true, items: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }] });
    expect(readFileSync(join(dir, 'results', `${NAME}.md`), 'utf8')).not.toContain('끝나지 않은');
    expect(readdirSync(join(dir, 'results')).sort()).toEqual([`${NAME}.json`, `${NAME}.md`]);
  });

  it('keeps the results when stopping the Worker fails', async () => {
    const dir = folder();
    const run = await evaluate(model, dir, {
      stop: () => {
        throw new Error('busy');
      },
    });
    expect(run.code).toBe(0);
    expect(saved(dir).complete).toBe(true);
  });

  it('asks nothing when the results folder cannot be written', async () => {
    const dir = folder();
    // A file where the folder should be.
    writeFileSync(join(dir, 'results'), '');
    const answers = ['y'];
    const run = await evaluate(model, dir, { answers });
    expect(run.code).toBe(1);
    expect(run.text).toContain('results');
    expect(run.starts).toEqual([]);
    expect(answers).toHaveLength(1);
  });

  it('says how many questions have no token count', async () => {
    const dir = folder();
    const timedOut = reply({ status: 'unavailable', result: 'error', answer: null, failure: 'timeout', tokens: { input: 0, output: 0 } });
    const run = await evaluate(model, dir, {
      worker: (text) => Response.json(text.endsWith('q1') ? timedOut : reply()),
    });
    expect(run.code).toBe(0);
    expect(run.text).toContain('토큰 수를 알 수 없는 질문 1개');
    expect(readFileSync(join(dir, 'results', `${NAME}.md`), 'utf8')).toContain('토큰 수를 알 수 없는 질문 1개');
    expect(saved(dir).totals.withoutTokens).toBe(1);
  });

  it.each([
    ['cannot be reached', () => new Response(null, { status: 500 })],
    ['ends in an error', () => Response.json(reply({ status: 'unavailable', result: 'error', answer: null, failure: 'timeout' }))],
  ])('fails when every question %s, after saving', async (_name, worker) => {
    const dir = folder();
    const run = await evaluate(model, dir, { worker });
    expect(run.code).toBe(1);
    expect(existsSync(join(dir, 'results', `${NAME}.json`))).toBe(true);
  });

  it('makes a result that examples approve accepts', async () => {
    const dir = folder();
    await evaluate([...model, '--examples'], dir);
    const data = saved(dir);
    expect(data.items.map((item: { question: string }) => item.question)).toEqual(ASK_EXAMPLES);

    const lines: string[] = [];
    const d1 = async (input: string | URL | Request, init: RequestInit = {}) => {
      const ok = (result: unknown) => Response.json({ success: true, result });
      if (!String(input).endsWith('/query')) return ok([{ uuid: 'db-id', name: 'ask-ggg' }]);
      const { sql } = JSON.parse(init.body as string) as { sql: string };
      return ok([{ success: true, results: sql.startsWith('SELECT') ? [{ value: 'docs-1' }] : [] }]);
    };
    const code = await examples(['approve', `${NAME}.json`], {
      env: { ASK_PRIVATE_DIR: dir },
      fetch: d1 as typeof fetch,
      out: (line) => lines.push(line),
      ask: async () => 'y',
      now: () => new Date('2027-01-02T00:00:00Z'),
      sleep: async () => {},
    });
    expect(code).toBe(0);
    expect(lines.join('\n')).toContain(`예시 답변 ${ASK_EXAMPLES.length}개`);
  });

  it.each([undefined, 'pending:abc'])('records no reuse version when the documents are %s', async (docs) => {
    const dir = folder();
    const run = await evaluate(model, dir, { docs: docs ?? '' });
    expect(run.text).toContain('주의');
    expect(saved(dir).reuseVersion).toBe('');
  });

  it.each([['n'], [null]])('starts nothing when the answer is %s', async (answer) => {
    const run = await evaluate(model, folder(), { answers: [answer] });
    expect(run.code).toBe(1);
    expect(run.starts).toEqual([]);
  });

  it.each([
    ['no model', []],
    ['an unknown model', ['--model', 'claude-fable-5-2']],
    ['a wrong effort', [...model, '--effort', 'high']],
    ['a wrong threshold', [...model, '--threshold', '2']],
    ['a file outside the private folder', [...model, '--questions', '../eval.json']],
    ['both question options', [...model, '--examples', '--questions', 'eval.json']],
  ])('refuses %s', async (_name, argv) => {
    const run = await evaluate(argv, folder());
    expect(run.code).toBe(1);
    expect(run.starts).toEqual([]);
  });

  it('refuses a question the Worker would refuse', async () => {
    const run = await evaluate(model, folder([question('q1', { question: '가'.repeat(301) })]));
    expect(run.code).toBe(1);
    expect(run.starts).toEqual([]);
    expect(readdirSync(folders.at(-1)!)).not.toContain('results');
  });
});
