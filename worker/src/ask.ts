import { ASK_MAX_LENGTH, type AskReply, type AskSource } from '../../src/data/ask';
import type { Draft } from './answer';
import { ClaudeError } from './claude';
import type { Config } from './config';
import type { Chunk } from './search';
import { isSettled, type Result, type Store } from './store';
import { hasBanned, questionKey, reuseVersion, sourceTexts } from './text';
import { TurnstileError } from './turnstile';

// The whole flow of one question. Every outside service comes in through Deps,
// so the evaluation script and the tests can run it with their own.

export interface Deps {
  verify(token: string, ip: string, signal: AbortSignal): Promise<boolean>;
  take(ip: string): Promise<'ok' | 'visitor' | 'site'>;
  search(question: string): Promise<Chunk[]>;
  generate(question: string, chunks: Chunk[], signal: AbortSignal): Promise<Draft>;
  store: Store;
  now(): Date;
  /** Off for evaluation: saved answers are then neither read nor written. */
  reuse: boolean;
}

export interface AskInput {
  question: string;
  token: string;
  ip: string;
}

/** Shorter than the 20 seconds the site waits, so the visitor gets our reply. */
const TIME_LIMIT = 18_000;
const MAX_TOKEN_LENGTH = 2048;
/** Room for the longest question and token, even with every character of the question escaped. */
const MAX_BODY_BYTES = 8192;

// Shared values: a blocked answer must be the very reply of a missing one.
const NOT_FOUND: AskReply = { status: 'not_found' };
const UNAVAILABLE: AskReply = { status: 'unavailable' };

/** The body as text, or null when it is longer than `max` bytes. */
async function readText(request: Request, max: number): Promise<string | null> {
  if (!request.body) return '';
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  // Leaving the loop early cancels the rest of the stream.
  for await (const bytes of request.body as ReadableStream<Uint8Array>) {
    size += bytes.byteLength;
    if (size > max) return null;
    text += decoder.decode(bytes, { stream: true });
  }
  return text + decoder.decode();
}

/** The question (trimmed) and token of a request, or null if it is not a valid one. */
export async function readAskBody(request: Request): Promise<{ question: string; token: string } | null> {
  let body: unknown;
  try {
    const text = await readText(request, MAX_BODY_BYTES);
    if (text === null) return null;
    body = JSON.parse(text);
  } catch {
    return null;
  }
  const { question, token } = (body ?? {}) as { question?: unknown; token?: unknown };
  if (typeof question !== 'string' || typeof token !== 'string') return null;

  const trimmed = question.trim();
  if (!trimmed || trimmed.length > ASK_MAX_LENGTH) return null;
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;
  return { question: trimmed, token };
}

/** Only the step and the kind of error: a message may repeat the question or the address. */
function logFailure(step: string, error: unknown): void {
  let kind: string = typeof error;
  if (error instanceof ClaudeError) {
    kind = `ClaudeError ${error.type}${error.status === undefined ? '' : ` ${error.status}`}`;
  } else if (error instanceof TurnstileError) {
    kind = `TurnstileError${error.code ? ` ${error.code}` : ''}`;
  } else if (error instanceof Error) {
    kind = error.constructor.name;
  }
  console.error(`ask: ${step} failed: ${kind}`);
}

class TimeUp extends Error {}

/** One time limit over all the parts, including those that ignore the signal. */
function deadline(ms: number) {
  const controller = new AbortController();
  let expire!: (error: TimeUp) => void;
  const expired = new Promise<never>((_resolve, reject) => (expire = reject));
  expired.catch(() => {});
  const timer = setTimeout(() => {
    controller.abort();
    expire(new TimeUp());
  }, ms);

  return {
    signal: controller.signal,
    /** Starts a part only while there is time, and waits no longer than that. */
    async run<T>(part: () => Promise<T>): Promise<T> {
      if (controller.signal.aborted) throw new TimeUp();
      return Promise.race([part(), expired]);
    },
    stop: () => clearTimeout(timer),
  };
}

/** What goes into the history; nothing when the question never got past the checks. */
interface Entry {
  result: Result;
  reused?: boolean;
  sent?: { answer: string; sources: AskSource[] };
}

/**
 * Answers one question. Nothing is written until `after` runs, so that the
 * visitor does not wait for it; `after` never rejects.
 */
export async function runAsk(
  input: AskInput,
  c: Config,
  d: Deps,
): Promise<{ reply: AskReply; after: () => Promise<void> }> {
  const { question, token, ip } = input;
  const time = deadline(TIME_LIMIT);
  const now = d.now();
  // Where a reusable answer is looked up and saved; unset when reuse must not happen.
  let slot: { key: string; version: string } | undefined;
  let counted = false;
  let step = 'verify';

  const done = (reply: AskReply, entry?: Entry) => {
    const toReuse = entry?.result === 'answered' && !entry.reused ? slot : undefined;
    const save = async (name: string, write: () => Promise<void>) => {
      try {
        await write();
      } catch (error) {
        logFailure(name, error);
      }
    };
    const after = async () => {
      if (!entry) return;
      const { result, reused = false, sent } = entry;
      const history = { question, answer: sent?.answer ?? null, sources: sent?.sources ?? [], result, reused };
      await save('save history', () => d.store.saveHistory(history, now));
      if (toReuse && sent) {
        await save('save answer', () => d.store.saveAnswer(toReuse.key, toReuse.version, question, sent, now));
      }
    };
    return { reply, after };
  };

  try {
    if (!(await time.run(() => d.verify(token, ip, time.signal)))) return done({ status: 'check_failed' });

    const key = questionKey(question);
    if (d.reuse && key) {
      // A failing store must not stop the visitor: go on without reuse.
      try {
        const docs = await time.run(() => d.store.docsVersion());
        if (isSettled(docs)) {
          // Read once: an answer made while the documents change keeps the old version.
          const version = await reuseVersion(docs, c);
          const found = await time.run(() => d.store.findAnswer(key, version, now));
          slot = { key, version };
          if (found) {
            return done({ status: 'answered', ...found }, { result: 'answered', reused: true, sent: found });
          }
        }
      } catch (error) {
        logFailure('read saved answer', error);
      }
    }

    step = 'take';
    const taken = await time.run(() => d.take(ip));
    if (taken !== 'ok') return done(taken === 'visitor' ? { status: 'visitor_limit' } : UNAVAILABLE);
    counted = true;

    step = 'search';
    const chunks = await time.run(() => d.search(question));
    if (!chunks.length) return done(NOT_FOUND, { result: 'not_found' });

    step = 'generate';
    const draft = await time.run(() => d.generate(question, chunks, time.signal));
    if (draft.kind === 'none') return done(NOT_FOUND, { result: 'not_found' });

    // Only what would be shown is checked. Blocking on the question would tell
    // a visitor that a guessed name was right.
    const { answer, sources } = draft;
    if (hasBanned([answer, ...sourceTexts(sources)], c.banned)) {
      return done(NOT_FOUND, { result: 'blocked' });
    }
    return done({ status: 'answered', answer, sources }, { result: 'answered', sent: { answer, sources } });
  } catch (error) {
    logFailure(step, error);
    return done(UNAVAILABLE, counted ? { result: 'error' } : undefined);
  } finally {
    time.stop();
  }
}
