import { createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Env } from '../src/config';
import worker from '../src/index';
import { d1Store, DOCS_VERSION, isSettled, PENDING, type Result } from '../src/store';

// Made-up questions and answers only.
const db = (env as Env).DB!;
const store = d1Store(db);

const DAY = 86_400_000;
const now = new Date('2027-06-15T18:00:00.000Z');
/** `days` before `now`, and `extra` milliseconds more. */
const ago = (days: number, extra = 0) => new Date(now.getTime() - days * DAY - extra);

const reply = { answer: '가짜 답변', sources: [{ title: '가짜 문서', url: 'https://g3biz.kr/' }] };
const entry = { question: '가짜 질문', ...reply, result: 'answered' as Result, reused: false };

const rows = async (table: 'history' | 'answers') =>
  (await db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all<Record<string, unknown>>()).results;

const columns = async (table: string) =>
  (await db.prepare('SELECT name FROM pragma_table_info(?)').bind(table).all<{ name: string }>()).results.map(
    (column) => column.name,
  );

/** What the example script will do: write a row of the other kind. */
const addExample = (key: string, version: string, at: Date) =>
  db
    .prepare(
      "INSERT INTO answers (key, version, question, answer, sources, kind, created_at) VALUES (?, ?, '예시 질문', '예시 답변', '[]', 'example', ?)",
    )
    .bind(key, version, at.toISOString())
    .run();

// Storage lasts for the whole test file.
beforeEach(async () => {
  await db.batch(['history', 'answers', 'meta'].map((table) => db.prepare(`DELETE FROM ${table}`)));
});

describe('schema', () => {
  it('keeps exactly these columns, none about the visitor', async () => {
    expect(await columns('history')).toEqual(['id', 'asked_at', 'question', 'answer', 'sources', 'result', 'reused']);
    expect(await columns('answers')).toEqual(['key', 'version', 'question', 'answer', 'sources', 'kind', 'created_at']);
    expect(await columns('meta')).toEqual(['name', 'value']);
  });

  it('rejects an unknown result or kind', async () => {
    await expect(store.saveHistory({ ...entry, result: 'other' as Result }, now)).rejects.toThrow(/CHECK/);
    await expect(
      db.prepare("INSERT INTO answers VALUES ('k', 'v', 'q', 'a', '[]', 'other', 't')").run(),
    ).rejects.toThrow(/CHECK/);
  });

  it('indexes both times', async () => {
    const { results } = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY name")
      .all<{ name: string }>();
    expect(results.map((index) => index.name)).toEqual(['answers_created_at', 'history_asked_at']);
  });
});

describe('docsVersion', () => {
  it('is empty until one is written', async () => {
    expect(await store.docsVersion()).toBe('');
  });

  it('reads the version from meta', async () => {
    expect(DOCS_VERSION).toBe('docs_version');
    await db.prepare('INSERT INTO meta (name, value) VALUES (?, ?)').bind(DOCS_VERSION, 'v1').run();
    expect(await store.docsVersion()).toBe('v1');
  });
});

describe('isSettled', () => {
  it('is true only for the version of a finished upload', () => {
    expect(isSettled('v1')).toBe(true);
    for (const version of [undefined, '', PENDING, `${PENDING}abc`]) expect(isSettled(version)).toBe(false);
  });
});

describe('answers', () => {
  it('finds a saved answer by key and version only', async () => {
    await store.saveAnswer('k', 'v1', '가짜 질문', reply, now);
    expect(await store.findAnswer('k', 'v1', now)).toEqual(reply);
    expect(await store.findAnswer('k', 'v2', now)).toBeNull();
    expect(await store.findAnswer('other', 'v1', now)).toBeNull();
    expect((await rows('answers'))[0]).toMatchObject({ kind: 'visitor', created_at: now.toISOString() });
  });

  it('uses a visitor answer up to exactly 30 days', async () => {
    await store.saveAnswer('k', 'v1', '가짜 질문', reply, ago(30));
    expect(await store.findAnswer('k', 'v1', now)).toEqual(reply);
    await store.saveAnswer('old', 'v1', '가짜 질문', reply, ago(30, 1));
    expect(await store.findAnswer('old', 'v1', now)).toBeNull();
  });

  it('uses an example answer however old it is', async () => {
    await addExample('k', 'v1', ago(400));
    expect(await store.findAnswer('k', 'v1', now)).toEqual({ answer: '예시 답변', sources: [] });
  });

  it('replaces an expired visitor answer', async () => {
    await store.saveAnswer('k', 'v1', '옛 질문', reply, ago(40));
    const next = { answer: '새 답변', sources: [{ title: '새 문서' }] };
    await store.saveAnswer('k', 'v1', '새 질문', next, now);
    expect(await store.findAnswer('k', 'v1', now)).toEqual(next);
    expect(await rows('answers')).toEqual([
      expect.objectContaining({ question: '새 질문', created_at: now.toISOString() }),
    ]);
  });

  it('never overwrites an example', async () => {
    await addExample('k', 'v1', ago(40));
    const before = await rows('answers');
    await store.saveAnswer('k', 'v1', '가짜 질문', reply, now);
    expect(await rows('answers')).toEqual(before);
  });
});

describe('saveHistory', () => {
  it('writes one row per question', async () => {
    await store.saveHistory(entry, now);
    await store.saveHistory({ ...entry, answer: null, sources: [], result: 'error', reused: true }, now);
    expect(await rows('history')).toEqual([
      {
        id: expect.any(Number),
        asked_at: now.toISOString(),
        question: '가짜 질문',
        answer: '가짜 답변',
        sources: JSON.stringify(reply.sources),
        result: 'answered',
        reused: 0,
      },
      expect.objectContaining({ answer: null, sources: '[]', result: 'error', reused: 1 }),
    ]);
  });

  it('keeps neither answer nor sources of a blocked reply', async () => {
    await store.saveHistory({ ...entry, result: 'blocked' }, now);
    expect(await rows('history')).toEqual([
      expect.objectContaining({ question: '가짜 질문', answer: null, sources: '[]', result: 'blocked' }),
    ]);
  });
});

/** History and visitor answers of several ages, and one old example. */
async function fill() {
  for (const [question, at] of [
    ['88', ago(88)],
    ['89', ago(89)],
    ['89+', ago(89, 1)],
    ['90', ago(90)],
  ] as const) {
    await store.saveHistory({ ...entry, question }, at);
  }
  await store.saveAnswer('30', 'v1', '가짜 질문', reply, ago(30));
  await store.saveAnswer('30+', 'v1', '가짜 질문', reply, ago(30, 1));
  await addExample('example', 'v1', ago(400));
}

const left = async () => ({
  history: (await rows('history')).map((row) => row.question),
  answers: (await rows('answers')).map((row) => row.key),
});

const kept = { history: ['88', '89'], answers: ['30', 'example'] };

describe('purge', () => {
  it('deletes history past 89 days and visitor answers past 30', async () => {
    await fill();
    await store.purge(now);
    expect(await left()).toEqual(kept);
  });
});

describe('scheduled', () => {
  const controller = createScheduledController({ scheduledTime: now, cron: '0 18 * * *' });

  it('purges as of the scheduled time, with nothing else configured', async () => {
    await fill();
    await worker.scheduled(controller, { DB: db });
    expect(await left()).toEqual(kept);
  });

  it('fails when the database is not bound', async () => {
    await expect(worker.scheduled(controller, {})).rejects.toThrow(/DB/);
  });
});
