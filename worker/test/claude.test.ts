import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClaudeError, claudeCaller } from '../src/claude';

// Made-up values only: nothing here reaches the real API.
const key = 'fake-api-key';
const body = { question: '가짜 질문' };
const message = {
  stop_reason: 'end_turn',
  content: [{ type: 'text', text: '가짜 답변' }],
  usage: { input_tokens: 2, output_tokens: 3 },
};

const ok = () => Response.json(message);
const failure = (status: number, headers: Record<string, string> = {}) => () =>
  Response.json(
    { type: 'error', error: { type: 'fake_error', message: '받은 본문' } },
    { status, headers: { 'request-id': 'req_fake', ...headers } },
  );
const dropped = (): Response => {
  throw new TypeError('raw network detail');
};

/** A fetch that plays the given steps in order and repeats the last one. */
function fakeFetch(...steps: (() => Response)[]) {
  let next = 0;
  return vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => steps[Math.min(next++, steps.length - 1)]!());
}

const signal = () => new AbortController().signal;

/** Runs one call with fake timers, so retry waits take no real time. */
async function run(fetcher: typeof fetch) {
  vi.useFakeTimers();
  const settled = claudeCaller(key, fetcher)(body, signal()).then(
    (value) => ({ value, error: undefined }),
    (error: unknown) => ({ value: undefined, error: error as ClaudeError }),
  );
  await vi.runAllTimersAsync();
  return settled;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('claudeCaller', () => {
  it('posts to the Messages API with exactly the three headers', async () => {
    const fetcher = fakeFetch(ok);
    expect((await run(fetcher)).value).toEqual(message);

    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      'content-type': 'application/json',
    });
    expect(JSON.parse(init?.body as string)).toEqual(body);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('retries a 529 once and returns the answer', async () => {
    const fetcher = fakeFetch(failure(529), ok);
    expect((await run(fetcher)).value).toEqual(message);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('gives up after the second 529', async () => {
    const fetcher = fakeFetch(failure(529));
    const { error } = await run(fetcher);
    expect(error).toBeInstanceOf(ClaudeError);
    expect(error).toMatchObject({ status: 529, type: 'fake_error', requestId: 'req_fake' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([408, 409, 429, 500])('retries a %i', async (status) => {
    const fetcher = fakeFetch(failure(status), ok);
    expect((await run(fetcher)).value).toEqual(message);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('retries a connection error once', async () => {
    const fetcher = fakeFetch(dropped, ok);
    expect((await run(fetcher)).value).toEqual(message);
    expect(fetcher).toHaveBeenCalledTimes(2);

    const twice = fakeFetch(dropped);
    expect((await run(twice)).error).toMatchObject({ type: 'connection_error' });
    expect(twice).toHaveBeenCalledTimes(2);
  });

  it.each([400, 401])('does not retry a %i', async (status) => {
    const fetcher = fakeFetch(failure(status), ok);
    expect((await run(fetcher)).error).toMatchObject({ status });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('follows x-should-retry over the status', async () => {
    const no = fakeFetch(failure(500, { 'x-should-retry': 'false' }), ok);
    expect((await run(no)).error).toMatchObject({ status: 500 });
    expect(no).toHaveBeenCalledTimes(1);

    const yes = fakeFetch(failure(400, { 'x-should-retry': 'true' }), ok);
    expect((await run(yes)).value).toEqual(message);
    expect(yes).toHaveBeenCalledTimes(2);
  });

  it('does not call again when retry-after is over 2 seconds', async () => {
    for (const after of ['30', new Date(Date.now() + 60_000).toUTCString()]) {
      const fetcher = fakeFetch(failure(429, { 'retry-after': after }), ok);
      expect((await run(fetcher)).error).toMatchObject({ status: 429 });
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });

  it.each([
    [undefined, 500],
    ['2', 2000],
    ['soon', 500],
  ])('waits before retrying (retry-after: %s)', async (after, delay) => {
    vi.useFakeTimers();
    const headers: Record<string, string> = after === undefined ? {} : { 'retry-after': after };
    const fetcher = fakeFetch(failure(529, headers), ok);
    const result = claudeCaller(key, fetcher)(body, signal());
    await vi.advanceTimersByTimeAsync(delay - 1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(result).resolves.toEqual(message);
  });

  it('stops at once when aborted while waiting', async () => {
    vi.useFakeTimers();
    const fetcher = fakeFetch(failure(529), ok);
    const controller = new AbortController();
    const result = claudeCaller(key, fetcher)(body, controller.signal);
    const rejected = expect(result).rejects.toMatchObject({ type: 'aborted' });
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    // No timer is advanced past this point.
    await rejected;
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('never retries an abort during fetch or while reading the body', async () => {
    for (const where of ['fetch', 'body']) {
      const controller = new AbortController();
      const abort = (): never => {
        controller.abort();
        throw new DOMException('aborted', 'AbortError');
      };
      const fetcher = fakeFetch(
        where === 'fetch' ? abort : () => new Response(new ReadableStream({ pull: abort }), { status: 529 }),
        ok,
      );
      await expect(claudeCaller(key, fetcher)(body, controller.signal)).rejects.toMatchObject({ type: 'aborted' });
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });

  it('does not call at all when already aborted', async () => {
    const fetcher = fakeFetch(ok);
    await expect(claudeCaller(key, fetcher)(body, AbortSignal.abort())).rejects.toMatchObject({ type: 'aborted' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    ['not JSON', () => new Response('<html>')],
    ['not a message', () => Response.json({ hello: 1 })],
  ])('fails on a response that is %s', async (_name, step) => {
    const fetcher = fakeFetch(step, ok);
    expect((await run(fetcher)).error).toMatchObject({ status: 200, type: 'invalid_response' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('still retries a 529 whose body is not JSON', async () => {
    const fetcher = fakeFetch(() => new Response('overloaded', { status: 529 }), ok);
    expect((await run(fetcher)).value).toEqual(message);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps the key, the request and the response body out of errors', async () => {
    const odd = () => Response.json({ error: { type: '가짜 질문', message: '가짜 질문' } }, { status: 400 });
    for (const step of [failure(400), odd, dropped, () => new Response('받은 본문')]) {
      const { error } = await run(fakeFetch(step));
      const text = [error!.message, String(error), error!.stack, JSON.stringify(error), String(error!.cause)].join(' ');
      for (const secret of [key, '가짜 질문', '받은 본문', 'raw network detail']) expect(text).not.toContain(secret);
    }
  });
});
