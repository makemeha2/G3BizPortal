import { describe, expect, it, vi } from 'vitest';
import { TurnstileError, verifyTurnstile } from '../src/turnstile';

// A fake siteverify only: nothing leaves this PC.
const passed = { success: true, action: 'ask', hostname: 'g3biz.kr' };
const fakeFetch = (body: unknown, init?: ResponseInit) =>
  vi.fn<typeof fetch>(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), init));

const verify = (fetcher: typeof fetch, ip = '203.0.113.7', signal = new AbortController().signal) =>
  verifyTurnstile('fake-token', ip, 'fake-secret', ['g3biz.kr', 'localhost'], signal, fetcher);

describe('verifyTurnstile', () => {
  it('posts the secret, token and address with the signal', async () => {
    const fetcher = fakeFetch(passed);
    const { signal } = new AbortController();
    await expect(verify(fetcher, '203.0.113.7', signal)).resolves.toBe(true);

    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(init!.method).toBe('POST');
    expect(init!.signal).toBe(signal);
    expect(Object.fromEntries(init!.body as URLSearchParams)).toEqual({
      secret: 'fake-secret',
      response: 'fake-token',
      remoteip: '203.0.113.7',
    });
  });

  it('leaves out an unknown address', async () => {
    const fetcher = fakeFetch(passed);
    await verify(fetcher, '');
    expect([...(fetcher.mock.calls[0][1]!.body as URLSearchParams).keys()]).toEqual(['secret', 'response']);
  });

  it('is false unless success, action and hostname all match', async () => {
    const wrong = [
      { ...passed, success: false },
      { ...passed, action: 'login' },
      { ...passed, action: undefined },
      { ...passed, hostname: 'g3biz.kr.evil.com' },
      { ...passed, hostname: undefined },
      // Verdicts about the visitor's token.
      { success: false, 'error-codes': ['invalid-input-response'] },
      { success: false, 'error-codes': ['timeout-or-duplicate'] },
      { success: false, 'error-codes': ['missing-input-response'] },
      { success: false, 'error-codes': [] },
    ];
    for (const body of wrong) await expect(verify(fakeFetch(body))).resolves.toBe(false);
  });

  it('throws, with only the known code, on a service or setup error', async () => {
    for (const code of ['internal-error', 'invalid-input-secret', 'missing-input-secret', 'bad-request']) {
      const body = { success: false, 'error-codes': ['fake text from the reply', code] };
      const error = await verify(fakeFetch(body)).catch((thrown: unknown) => thrown);
      expect(error).toBeInstanceOf(TurnstileError);
      expect(error).toMatchObject({ code, message: `Turnstile gave no verdict: ${code}` });
    }
  });

  it('throws when there is no verdict to read', async () => {
    for (const body of [{}, null, { success: 'true' }, { ...passed, success: 'true' }]) {
      await expect(verify(fakeFetch(body))).rejects.toThrow(TurnstileError);
    }
    await expect(verify(fakeFetch(passed, { status: 500 }))).rejects.toThrow();
    await expect(verify(fakeFetch('<html>'))).rejects.toThrow();
  });
});
