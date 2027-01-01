import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AskSource } from '../../src/data/ask';
import type { Draft } from '../src/answer';
import { runAsk, type Deps } from '../src/ask';
import { ClaudeError } from '../src/claude';
import type { Config } from '../src/config';
import type { Chunk } from '../src/search';
import type { Store } from '../src/store';
import { TurnstileError } from '../src/turnstile';
import { reuseVersion } from '../src/text';

// Fakes only: no search, Claude, Turnstile or database.
const config = { model: 'fake-model', effort: 'low', banned: ['가짜회사', '홍길동', 'ACME'] } as Config;
const NOW = new Date('2027-01-01T00:00:00Z');
const QUESTION = '무엇을 만들었나요?';
const IP = '203.0.113.7';

const answer: { answer: string; sources: AskSource[] } = { answer: '가짜 답변입니다.', sources: [{ title: '가짜 문서', url: 'https://g3biz.kr/' }] };
const draft: Draft = { kind: 'answer', ...answer };
const chunks: Chunk[] = [{ text: '가짜 본문', score: 0.5, title: '가짜 문서' }];

/** Passing fakes that write the name of each call to `log`. */
function fakes(over: Partial<Omit<Deps, 'store'>> = {}, storeOver: Partial<Store> = {}) {
  const log: string[] = [];
  const named = <A extends unknown[], R>(name: string, fn: (...args: A) => R) =>
    vi.fn((...args: A): R => {
      log.push(name);
      return fn(...args);
    });
  const store = {
    docsVersion: named('docsVersion', storeOver.docsVersion ?? (async () => 'v1')),
    findAnswer: named('findAnswer', storeOver.findAnswer ?? (async () => null)),
    saveAnswer: named('saveAnswer', storeOver.saveAnswer ?? (async () => {})),
    saveHistory: named('saveHistory', storeOver.saveHistory ?? (async () => {})),
    purge: vi.fn(async () => {}),
  };
  const deps = {
    verify: named('verify', over.verify ?? (async () => true)),
    take: named('take', over.take ?? (async () => 'ok' as const)),
    search: named('search', over.search ?? (async () => chunks)),
    generate: named('generate', over.generate ?? (async () => draft)),
    store,
    now: () => NOW,
    reuse: over.reuse ?? true,
  };
  return { deps, store, log };
}

const input = (question = QUESTION) => ({ question, token: 'fake-token', ip: IP });

/** Runs one question and the saving that follows it. */
async function ask(f: ReturnType<typeof fakes>, question = QUESTION) {
  const { reply, after } = await runAsk(input(question), config, f.deps);
  await after();
  return reply;
}

const history = (result: string, reused = false, sent?: typeof answer) => [
  { question: QUESTION, answer: sent?.answer ?? null, sources: sent?.sources ?? [], result, reused },
  NOW,
];

const ALL_STEPS = [
  'verify',
  'docsVersion',
  'findAnswer',
  'take',
  'search',
  'generate',
  'saveHistory',
  'saveAnswer',
];

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('runAsk order', () => {
  it('checks, looks for a saved answer, counts, searches, then answers', async () => {
    const f = fakes();
    await expect(ask(f)).resolves.toEqual({ status: 'answered', ...answer });
    expect(f.log).toEqual(ALL_STEPS);
    expect(f.deps.verify).toHaveBeenCalledWith('fake-token', IP, expect.any(AbortSignal));
    expect(f.deps.take).toHaveBeenCalledWith(IP);
    expect(f.deps.search).toHaveBeenCalledWith(QUESTION);
    expect(f.deps.generate).toHaveBeenCalledWith(QUESTION, chunks, expect.any(AbortSignal));
    const version = await reuseVersion('v1', config);
    expect(f.store.findAnswer).toHaveBeenCalledWith('무엇을만들었나요', version, NOW);
    expect(f.store.saveAnswer).toHaveBeenCalledWith('무엇을만들었나요', version, QUESTION, answer, NOW);
    expect(f.store.saveHistory).toHaveBeenCalledWith(...history('answered', false, answer));
  });

  it('saves nothing before after() runs', async () => {
    const f = fakes();
    await runAsk(input(), config, f.deps);
    expect(f.store.saveHistory).not.toHaveBeenCalled();
    expect(f.store.saveAnswer).not.toHaveBeenCalled();
  });

  it('sends a saved answer without counting, searching or calling Claude', async () => {
    const f = fakes({}, { findAnswer: async () => answer });
    await expect(ask(f)).resolves.toEqual({ status: 'answered', ...answer });
    expect(f.log).toEqual(['verify', 'docsVersion', 'findAnswer', 'saveHistory']);
    expect(f.store.saveHistory).toHaveBeenCalledWith(...history('answered', true, answer));
  });
});

describe('runAsk saved-answer key', () => {
  it('differs for questions that differ by a symbol', async () => {
    const f = fakes();
    for (const question of ['C# 경험?', 'C++ 경험?', 'C 경험?']) await ask(f, question);
    const keys = ['c#경험', 'c++경험', 'c경험'];
    expect(f.store.findAnswer.mock.calls.map(([key]) => key)).toEqual(keys);
    expect(f.store.saveAnswer.mock.calls.map(([key]) => key)).toEqual(keys);
  });
});

describe('runAsk without reuse', () => {
  const noReuse = ['verify', 'take', 'search', 'generate', 'saveHistory'];

  it('neither reads nor writes saved answers when reuse is off', async () => {
    const f = fakes({ reuse: false });
    await expect(ask(f)).resolves.toMatchObject({ status: 'answered' });
    expect(f.log).toEqual(noReuse);
  });

  it('does the same for a question with no letter or digit', async () => {
    const f = fakes();
    await ask(f, '???');
    expect(f.log).toEqual(noReuse);
  });

  it('does not reuse before the documents have a version', async () => {
    const f = fakes({}, { docsVersion: async () => '' });
    await ask(f);
    expect(f.log).toEqual(['verify', 'docsVersion', 'take', 'search', 'generate', 'saveHistory']);
  });

  it('counts an unfinished upload as no version', async () => {
    const f = fakes({}, { docsVersion: async () => 'pending:abc', findAnswer: async () => answer });
    await expect(ask(f)).resolves.toMatchObject({ status: 'answered' });
    expect(f.log).toEqual(['verify', 'docsVersion', 'take', 'search', 'generate', 'saveHistory']);
  });

  it('still answers, but saves no answer, when a read fails', async () => {
    const fail = async () => {
      throw new Error('fake');
    };
    for (const broken of [{ docsVersion: fail }, { findAnswer: fail }]) {
      const f = fakes({}, broken);
      await expect(ask(f)).resolves.toMatchObject({ status: 'answered' });
      expect(f.store.saveAnswer).not.toHaveBeenCalled();
      expect(f.store.saveHistory).toHaveBeenCalledTimes(1);
    }
  });

  it('saves with the version read when the request started', async () => {
    let docs = 'v1';
    const saved = new Map<string, typeof answer>();
    const f = fakes(
      {
        generate: async () => {
          docs = 'v2'; // The documents are uploaded again while Claude writes.
          return draft;
        },
      },
      {
        docsVersion: async () => docs,
        findAnswer: async (key, version) => saved.get(`${key} ${version}`) ?? null,
        saveAnswer: async (key, version, _question, a) => void saved.set(`${key} ${version}`, a),
      },
    );
    await ask(f);
    expect(f.store.docsVersion).toHaveBeenCalledTimes(1);
    expect(f.store.saveAnswer.mock.calls[0][1]).toBe(await reuseVersion('v1', config));

    await ask(f);
    expect(f.deps.generate).toHaveBeenCalledTimes(2);
  });
});

describe('runAsk results that stop early', () => {
  it('says check_failed, and keeps no history', async () => {
    const f = fakes({ verify: async () => false });
    await expect(ask(f)).resolves.toEqual({ status: 'check_failed' });
    expect(f.log).toEqual(['verify']);
  });

  it('tells a visitor at the limit, and calls the site limit unavailable', async () => {
    for (const [taken, status] of [
      ['visitor', 'visitor_limit'],
      ['site', 'unavailable'],
    ] as const) {
      const f = fakes({ take: async () => taken });
      await expect(ask(f)).resolves.toEqual({ status });
      expect(f.log).toEqual(['verify', 'docsVersion', 'findAnswer', 'take']);
    }
  });

  it('is unavailable, with no history, when the check or the count throws', async () => {
    const fail = async () => {
      throw new Error('fake');
    };
    for (const over of [{ verify: fail }, { take: fail }]) {
      const f = fakes(over);
      await expect(ask(f)).resolves.toEqual({ status: 'unavailable' });
      expect(f.deps.search).not.toHaveBeenCalled();
      expect(f.store.saveHistory).not.toHaveBeenCalled();
    }
  });

  it('is unavailable, and records an error, when search or Claude throws', async () => {
    const fail = async () => {
      throw new ClaudeError('overloaded_error', 529);
    };
    for (const over of [{ search: fail }, { generate: fail }]) {
      const f = fakes(over);
      await expect(ask(f)).resolves.toEqual({ status: 'unavailable' });
      expect(f.store.saveHistory).toHaveBeenCalledWith(...history('error'));
      expect(f.store.saveAnswer).not.toHaveBeenCalled();
    }
  });

  it('says not_found without calling Claude when search finds nothing', async () => {
    const f = fakes({ search: async () => [] });
    await expect(ask(f)).resolves.toEqual({ status: 'not_found' });
    expect(f.deps.generate).not.toHaveBeenCalled();
    expect(f.store.saveHistory).toHaveBeenCalledWith(...history('not_found'));
    expect(f.store.saveAnswer).not.toHaveBeenCalled();
  });

  it('says not_found when the draft has no answer', async () => {
    const f = fakes({ generate: async () => ({ kind: 'none' }) });
    await expect(ask(f)).resolves.toEqual({ status: 'not_found' });
    expect(f.store.saveHistory).toHaveBeenCalledWith(...history('not_found'));
    expect(f.store.saveAnswer).not.toHaveBeenCalled();
  });
});

describe('runAsk banned words', () => {
  const inAnswer: Draft = { ...draft, answer: '홍길동이 만들었습니다.' };
  const inTitle: Draft = { ...draft, sources: [{ title: '가짜 문서' }, { title: 'ACME 소개' }] };
  const withUrl = (path: string): Draft => ({
    ...draft,
    sources: [{ title: '가짜 문서', url: `https://blog.g3biz.kr/${path}` }],
  });
  const inUrl = withUrl('posts/acme-1');
  const inEncodedUrl = withUrl(`100%/%FF${encodeURIComponent('가짜회사')}`);

  it('blocks the answer, any source title or any source address with the very not_found reply', async () => {
    const none = fakes({ generate: async () => ({ kind: 'none' }) });
    const notFound = await ask(none);
    for (const blocked of [inAnswer, inTitle, inUrl, inEncodedUrl]) {
      const f = fakes({ generate: async () => blocked });
      const reply = await ask(f);
      expect(reply).toBe(notFound);
      expect(reply).toEqual({ status: 'not_found' });
      expect(f.store.saveHistory).toHaveBeenCalledWith(...history('blocked'));
      expect(f.store.saveAnswer).not.toHaveBeenCalled();
    }
  });

  it('still shows an address with a malformed escape and no banned word', async () => {
    const f = fakes({ generate: async () => withUrl('100%/%zz/%E0%A4') });
    await expect(ask(f)).resolves.toMatchObject({ status: 'answered' });
  });

  it('treats a guessed name in the question like any other name', async () => {
    const run = async (name: string) => {
      const f = fakes();
      const reply = await ask(f, `${name}에 다녔나요? ${QUESTION}`);
      return { reply, log: f.log, saved: f.store.saveAnswer.mock.calls.length };
    };
    const guess = await run('가짜회사');
    expect(guess).toEqual(await run('아무상점'));
    expect(guess).toMatchObject({ reply: { status: 'answered' }, log: ALL_STEPS, saved: 1 });
  });
});

describe('runAsk saving', () => {
  it('tries both saves even when one fails, and after() does not reject', async () => {
    const fail = async () => {
      throw new Error('fake');
    };
    for (const broken of [{ saveHistory: fail }, { saveAnswer: fail }]) {
      const f = fakes({}, broken);
      const { reply, after } = await runAsk(input(), config, f.deps);
      await expect(after()).resolves.toBeUndefined();
      expect(reply).toMatchObject({ status: 'answered' });
      expect(f.store.saveHistory).toHaveBeenCalled();
      expect(f.store.saveAnswer).toHaveBeenCalled();
    }
  });
});

describe('runAsk time limit', () => {
  const never = () => new Promise<never>(() => {});

  /** Runs with a part that never settles and ignores the signal. */
  async function stuck(f: ReturnType<typeof fakes>) {
    vi.useFakeTimers();
    let done = false;
    const result = runAsk(input(), config, f.deps).finally(() => (done = true));
    await vi.advanceTimersByTimeAsync(17_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const { reply, after } = await result;
    await after();
    return reply;
  }

  it.each([
    ['verify', { verify: never }, {}, ['verify']],
    ['docsVersion', {}, { docsVersion: never }, ['verify', 'docsVersion']],
    ['findAnswer', {}, { findAnswer: never }, ['verify', 'docsVersion', 'findAnswer']],
    ['take', { take: never }, {}, ['verify', 'docsVersion', 'findAnswer', 'take']],
    ['search', { search: never }, {}, ['verify', 'docsVersion', 'findAnswer', 'take', 'search', 'saveHistory']],
    ['generate', { generate: never }, {}, [...ALL_STEPS.slice(0, 6), 'saveHistory']],
  ])('gives up on a stuck %s and starts nothing after it', async (_name, over, storeOver, steps) => {
    const f = fakes(over, storeOver);
    await expect(stuck(f)).resolves.toEqual({ status: 'unavailable' });
    expect(f.log).toEqual(steps);
  });

  it('counts the whole request, not each part', async () => {
    const wait = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 9_000));
    const f = fakes({ verify: () => wait(true), search: () => wait(chunks) });
    await expect(stuck(f)).resolves.toEqual({ status: 'unavailable' });
    expect(f.deps.generate).not.toHaveBeenCalled();
  });

  it('aborts the signal given to a running part', async () => {
    let signal: AbortSignal | undefined;
    const f = fakes({
      generate: (_q, _c, s) => {
        signal = s;
        return never();
      },
    });
    await stuck(f);
    expect(signal!.aborted).toBe(true);
  });

  it('leaves no timer behind', async () => {
    vi.useFakeTimers();
    await ask(fakes());
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('runAsk logging', () => {
  const SECRET = `${QUESTION} ${IP} fake-token`;
  const fail = async () => {
    throw new TypeError(SECRET);
  };

  it('writes only a step name and the kind of error', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const cases = [
      fakes({ verify: fail }),
      fakes({
        verify: async () => {
          throw new TurnstileError('invalid-input-secret');
        },
      }),
      fakes({ take: fail }),
      fakes({ search: fail }),
      fakes({
        generate: async () => {
          throw new ClaudeError('overloaded_error', 529, SECRET);
        },
      }),
      fakes({}, { docsVersion: fail, saveHistory: fail }),
      fakes({}, { saveAnswer: fail }),
    ];
    for (const f of cases) await ask(f);

    const lines = spies.flatMap((spy) => spy.mock.calls).map((args) => args.join(' '));
    expect(lines).toEqual([
      'ask: verify failed: TypeError',
      'ask: verify failed: TurnstileError invalid-input-secret',
      'ask: take failed: TypeError',
      'ask: search failed: TypeError',
      'ask: generate failed: ClaudeError overloaded_error 529',
      'ask: read saved answer failed: TypeError',
      'ask: save history failed: TypeError',
      'ask: save answer failed: TypeError',
    ]);
  });
});
