import type { AskSource } from '../../src/data/ask';

// Questions, answers and what happened to them, in D1. The tables are in
// ../migrations. The time is always passed in, and nothing here is logged.
// Only types are imported, so Node scripts can share the values below.

export type Result = 'answered' | 'not_found' | 'blocked' | 'error';

export interface Store {
  /** The version of the uploaded documents, '' before the first upload. */
  docsVersion(): Promise<string>;
  findAnswer(key: string, version: string, now: Date): Promise<{ answer: string; sources: AskSource[] } | null>;
  saveAnswer(
    key: string,
    version: string,
    question: string,
    a: { answer: string; sources: AskSource[] },
    now: Date,
  ): Promise<void>;
  saveHistory(
    h: { question: string; answer: string | null; sources: AskSource[]; result: Result; reused: boolean },
    now: Date,
  ): Promise<void>;
  purge(now: Date): Promise<void>;
}

/** The `meta` row that holds the version of the uploaded documents. */
export const DOCS_VERSION = 'docs_version';
/** Starts the version while an upload is not finished, so the next run finishes it. */
export const PENDING = 'pending:';

/** False before the first upload and while one is not finished: then no saved answer may be used or made. */
export const isSettled = (version: string | undefined): version is string =>
  Boolean(version) && !version!.startsWith(PENDING);

// The site promises 90 days. The purge runs once a day, so a row can get almost
// a day older than this before it goes.
const HISTORY_DAYS = 89;
const VISITOR_ANSWER_DAYS = 30;

/** The oldest time still within `days` of `now`, as stored in the tables. */
const cutoff = (now: Date, days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

export function d1Store(db: D1Database): Store {
  return {
    async docsVersion() {
      const value = await db.prepare('SELECT value FROM meta WHERE name = ?').bind(DOCS_VERSION).first<string>('value');
      return value ?? '';
    },

    async findAnswer(key, version, now) {
      const row = await db
        .prepare(
          "SELECT answer, sources FROM answers WHERE key = ? AND version = ? AND (kind = 'example' OR created_at >= ?)",
        )
        .bind(key, version, cutoff(now, VISITOR_ANSWER_DAYS))
        .first<{ answer: string; sources: string }>();
      return row && { answer: row.answer, sources: JSON.parse(row.sources) as AskSource[] };
    },

    async saveAnswer(key, version, question, a, now) {
      // One statement, so an example written in between is not overwritten either.
      await db
        .prepare(
          `INSERT INTO answers (key, version, question, answer, sources, kind, created_at)
           VALUES (?, ?, ?, ?, ?, 'visitor', ?)
           ON CONFLICT (key, version) DO UPDATE SET
             question = excluded.question, answer = excluded.answer,
             sources = excluded.sources, created_at = excluded.created_at
           WHERE answers.kind = 'visitor'`,
        )
        .bind(key, version, question, a.answer, JSON.stringify(a.sources), now.toISOString())
        .run();
    },

    async saveHistory(h, now) {
      // The visitor never saw a blocked answer, and it may hold what must not be kept.
      const blocked = h.result === 'blocked';
      await db
        .prepare(
          'INSERT INTO history (asked_at, question, answer, sources, result, reused) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .bind(
          now.toISOString(),
          h.question,
          blocked ? null : h.answer,
          JSON.stringify(blocked ? [] : h.sources),
          h.result,
          h.reused ? 1 : 0,
        )
        .run();
    },

    async purge(now) {
      await db.batch([
        db.prepare('DELETE FROM history WHERE asked_at < ?').bind(cutoff(now, HISTORY_DAYS)),
        db
          .prepare("DELETE FROM answers WHERE kind = 'visitor' AND created_at < ?")
          .bind(cutoff(now, VISITOR_ANSWER_DAYS)),
      ]);
    },
  };
}
