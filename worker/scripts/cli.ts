// What the operator commands share: where their input and output come from,
// the y/N question, and running a command when its file is started.

import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { Failure } from './private.ts';

export interface Deps {
  env: Record<string, string | undefined>;
  fetch: typeof fetch;
  out: (line: string) => void;
  /** The typed answer, or null when there is no terminal to ask on. */
  ask: (question: string) => Promise<string | null>;
  now: () => Date;
  sleep: (ms: number) => Promise<unknown>;
}

export const liveDeps = (): Deps => ({
  env: process.env,
  fetch,
  out: (line) => console.log(line),
  async ask(question) {
    if (!process.stdin.isTTY) return null;
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await terminal.question(question);
    } finally {
      terminal.close();
    }
  },
  now: () => new Date(),
  sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
});

export const isYes = (answer: string | null): boolean => answer?.trim().toLowerCase() === 'y';

/** What to say when the answer was not yes. */
export const notConfirmed = (answer: string | null): string =>
  answer === null ? '터미널에서 실행해야 확인할 수 있습니다. 멈춥니다.' : '멈췄습니다.';

/** A few at a time. After a failure nothing new starts, and the ones running finish. */
export async function inParallel<T>(items: T[], atOnce: number, work: (item: T) => Promise<unknown>): Promise<void> {
  const queue = [...items];
  const errors: unknown[] = [];
  const worker = async () => {
    while (queue.length && !errors.length) {
      await work(queue.shift()!).catch((error) => errors.push(error));
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  if (errors.length) throw errors[0];
}

/** Only a Failure is shown: other errors may carry a private path or the account id. */
export async function guard(out: Deps['out'], command: () => number | Promise<number>): Promise<number> {
  try {
    return await command();
  } catch (error) {
    out(error instanceof Failure ? error.message : '예상하지 못한 오류로 멈췄습니다.');
    return 1;
  }
}

/** True when the file at `url` is the one Node was started with. */
export const isMain = (url: string): boolean =>
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(url);
