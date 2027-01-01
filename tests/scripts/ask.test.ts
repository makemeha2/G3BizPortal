// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ASK_TEXTS, type AskReply } from '../../src/data/ask';
import { initAsk, turnstileCheck, type HumanCheck } from '../../src/scripts/ask';

const ENDPOINT = 'http://ask.test';
const EXAMPLE = '어떤 일을 해왔나요?';

// The parts of Ask.astro that the script uses.
const BAND = `
  <section class="ask">
    <form class="ask-form" novalidate>
      <input class="ask-input" type="text" maxlength="300">
      <button class="ask-submit" type="submit">묻기</button>
      <div class="ask-check"></div>
      <div class="ask-examples"><button type="button" data-example>${EXAMPLE}</button></div>
    </form>
    <div class="ask-result" role="status">
      <p class="ask-question" hidden><b>질문</b><span></span></p>
      <p class="ask-answer" hidden></p>
      <p class="ask-sources" hidden><span>근거:</span></p>
      <div class="ask-contacts" hidden><a href="mailto:hello@example.com">메일</a></div>
      <div class="ask-foot" hidden>
        <span class="ask-disclaimer">안내</span>
        <button class="ask-close" type="button">닫기</button>
      </div>
    </div>
  </section>`;

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const band = () => $('.ask');
const input = () => $<HTMLInputElement>('.ask-input');
const button = () => $<HTMLButtonElement>('.ask-submit');
const flush = () => vi.advanceTimersByTimeAsync(0);

function ask(question = '질문입니다') {
  input().value = question;
  button().click();
  return flush();
}

/** What Enter in a text field does in a browser: submit, unless the keydown was cancelled. */
function pressEnter(init: KeyboardEventInit = {}) {
  const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
  if (input().dispatchEvent(key)) $<HTMLFormElement>('.ask-form').requestSubmit();
  return flush();
}

const json = (body: unknown, status = 200) => Response.json(body, { status });
const answered: AskReply = { status: 'answered', answer: '답입니다.', sources: [] };

let cleanups: Array<() => void> = [];

function setup(options: {
  reply?: (init: RequestInit) => Promise<Response> | Response;
  status?: () => Promise<Response> | Response;
  check?: () => Promise<HumanCheck>;
  timeoutMs?: number;
} = {}) {
  let tokens = 0;
  const check = {
    token: vi.fn(async () => `token-${++tokens}`),
    reset: vi.fn(),
  };
  const load = vi.fn(options.check ?? (async () => check));
  const posts: Array<{ url: string; init: RequestInit }> = [];
  const fakeFetch = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    if (String(url).endsWith('/status')) return (options.status ?? (() => json({ on: true })))();
    posts.push({ url: String(url), init });
    return (options.reply ?? (() => json(answered)))(init);
  });
  const cleanup = initAsk(document, {
    endpoint: ENDPOINT,
    check: load,
    fetch: fakeFetch as typeof fetch,
    timeoutMs: options.timeoutMs,
  });
  cleanups.push(cleanup);
  const sent = () => posts.map((p) => JSON.parse(p.init.body as string) as { question: string; token: string });
  return { check, load, posts, sent, cleanup, fakeFetch };
}

/** A request that only ends when it is aborted, or when the test answers it. */
function held() {
  let answer!: (res: Response) => void;
  const reply = (init: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      answer = resolve;
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
  return { reply, answer: (res: Response) => answer(res) };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = BAND;
});

afterEach(() => {
  cleanups.forEach((c) => c());
  cleanups = [];
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('first press', () => {
  test('nothing loads the check before it', async () => {
    const { load, fakeFetch } = setup();
    await flush();
    expect(load).not.toHaveBeenCalled();
    expect(band().classList.contains('is-used')).toBe(false);
    expect(fakeFetch.mock.calls.map((c) => c[0])).toEqual([`${ENDPOINT}/status`]);
  });

  test.each([
    ['focus', () => input().focus()],
    ['click', () => input().click()],
    ['a submit', () => button().click()],
  ])('%s loads it once and shows the notice', async (_, press) => {
    const { load } = setup();
    press();
    input().focus();
    input().click();
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(band().classList.contains('is-used')).toBe(true);
  });

  test('an input already focused when the script starts counts as the first press', async () => {
    input().focus();
    const { load, posts } = setup();
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(band().classList.contains('is-used')).toBe(true);
    expect(posts).toHaveLength(0);
  });

  test('an example only fills the input', async () => {
    const { load, posts } = setup();
    $('[data-example]').click();
    await flush();
    expect(input().value).toBe(EXAMPLE);
    expect(document.activeElement).toBe(input());
    expect(load).toHaveBeenCalledTimes(1);
    expect(posts).toHaveLength(0);
  });
});

describe('sending', () => {
  test('posts the trimmed question with a token and shows it', async () => {
    const { posts, sent } = setup();
    await ask('  왜 만들었나요?  ');
    expect(posts[0].url).toBe(`${ENDPOINT}/ask`);
    expect(posts[0].init.method).toBe('POST');
    expect(new Headers(posts[0].init.headers).get('Content-Type')).toBe('application/json');
    expect(sent()).toEqual([{ question: '왜 만들었나요?', token: 'token-1' }]);
    expect($('.ask-question span').textContent).toBe('왜 만들었나요?');
  });

  test('Enter sends', async () => {
    const { posts } = setup();
    input().value = '질문';
    await pressEnter();
    expect(posts).toHaveLength(1);
  });

  test.each([
    ['isComposing', { isComposing: true }],
    ['keyCode 229', { keyCode: 229 }],
  ])('Enter while composing Hangul (%s) does not send', async (_, init) => {
    const { posts } = setup();
    input().value = '질문';
    await pressEnter(init);
    expect(posts).toHaveLength(0);
  });

  test('blank input is not sent', async () => {
    const { posts, check } = setup();
    await ask('   ');
    expect(posts).toHaveLength(0);
    expect(check.token).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input());
  });

  test('says 찾는 중 while waiting and sends only once', async () => {
    const request = held();
    const { posts } = setup({ reply: request.reply });
    button().focus();
    await ask();
    expect(button().textContent).toBe('찾는 중');
    expect(button().getAttribute('aria-disabled')).toBe('true');
    expect(button().disabled).toBe(false);
    expect(input().disabled || input().readOnly).toBe(false);
    expect($('.ask-result .visually-hidden').textContent).toBe('찾는 중');
    await ask('또 질문');
    await pressEnter();
    expect(posts).toHaveLength(1);

    request.answer(json(answered));
    await flush();
    expect(button().textContent).toBe('묻기');
    expect(button().hasAttribute('aria-disabled')).toBe(false);
    expect($('.ask-result .visually-hidden').textContent).toBe('');
    // The question that was sent, not what has been typed since.
    expect($('.ask-question span').textContent).toBe('질문입니다');
  });

  test('a new question clears the previous result first', async () => {
    const request = held();
    let first = true;
    setup({
      reply: (init) => {
        if (!first) return request.reply(init);
        first = false;
        return json(answered);
      },
    });
    await ask('첫째');
    await ask('둘째');
    for (const part of ['.ask-question', '.ask-answer', '.ask-sources', '.ask-contacts', '.ask-foot']) {
      expect($(part).hidden, part).toBe(true);
    }
    expect(band().classList.contains('has-answer')).toBe(false);
  });
});

describe('results', () => {
  const shown = () => ({
    question: !$('.ask-question').hidden,
    text: $('.ask-answer').hidden ? null : $('.ask-answer').textContent,
    contacts: !$('.ask-contacts').hidden,
    disclaimer: !$('.ask-foot').hidden && !$('.ask-disclaimer').hidden,
    close: !$('.ask-foot').hidden,
    sources: !$('.ask-sources').hidden,
  });
  const result = (text: string, contacts: boolean) => ({
    question: true,
    text,
    contacts,
    disclaimer: false,
    close: true,
    sources: false,
  });

  test('an answer comes with the disclaimer and no contacts', async () => {
    setup();
    await ask();
    expect(shown()).toEqual({ ...result('답입니다.', false), disclaimer: true });
    expect(band().classList.contains('has-answer')).toBe(true);
  });

  test.each([
    ['not_found', 200, true],
    ['check_failed', 403, false],
    ['visitor_limit', 429, true],
    ['unavailable', 503, true],
  ] as const)('%s shows its words', async (status, code, contacts) => {
    const { check } = setup({ reply: () => json({ status }, code) });
    await ask();
    expect(shown()).toEqual(result(ASK_TEXTS[status], contacts));
    expect(check.reset).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a body that is not JSON', () => new Response('<html>', { status: 502 })],
    ['a bad request', () => json({ status: 'bad_request' }, 400)],
    ['an unknown status', () => json({ status: 'waiting' })],
    ['an inherited name as status', () => json({ status: 'toString' })],
    ['null', () => json(null)],
    ['an answer without text', () => json({ status: 'answered', sources: [] })],
    ['an answer with broken sources', () => json({ status: 'answered', answer: '답', sources: [null] })],
  ])('%s reads as unavailable', async (_, reply) => {
    const { check } = setup({ reply });
    await ask();
    expect(shown()).toEqual(result(ASK_TEXTS.unavailable, true));
    expect(check.reset).toHaveBeenCalledTimes(1);
  });

  test('gives up after 20 seconds and aborts the request', async () => {
    const { check, posts } = setup({ reply: held().reply });
    await ask();
    await vi.advanceTimersByTimeAsync(19_999);
    expect(button().textContent).toBe('찾는 중');
    await vi.advanceTimersByTimeAsync(1);
    expect(shown()).toEqual(result(ASK_TEXTS.unavailable, true));
    expect(posts[0].init.signal?.aborted).toBe(true);
    expect(check.reset).toHaveBeenCalledTimes(1);
    expect(button().textContent).toBe('묻기');
  });

  test('the time limit starts when the token is there', async () => {
    const request = held();
    let give!: (token: string) => void;
    const slow = { token: () => new Promise<string>((resolve) => (give = resolve)), reset: vi.fn() };
    setup({ reply: request.reply, check: async () => slow });
    await ask();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(button().textContent).toBe('찾는 중');
    give('late-token');
    await vi.advanceTimersByTimeAsync(19_000);
    request.answer(json(answered));
    await flush();
    expect($('.ask-answer').textContent).toBe('답입니다.');
  });

  test('a check that fails to load says so, and the next submit tries again', async () => {
    let fail = true;
    const check = { token: async () => 'token', reset: vi.fn() };
    const { load, posts } = setup({
      check: async () => {
        if (fail) throw new Error('blocked');
        return check;
      },
    });
    await ask();
    expect(shown()).toEqual(result(ASK_TEXTS.check_failed, false));
    expect(posts).toHaveLength(0);
    fail = false;
    await ask();
    expect(load).toHaveBeenCalledTimes(2);
    expect($('.ask-answer').textContent).toBe('답입니다.');
  });

  test('a check that gives no token says so and is reset', async () => {
    const check = { token: () => Promise.reject(new Error('widget error')), reset: vi.fn() };
    const { posts } = setup({ check: async () => check });
    await ask();
    expect(shown()).toEqual(result(ASK_TEXTS.check_failed, false));
    expect(check.reset).toHaveBeenCalledTimes(1);
    expect(posts).toHaveLength(0);
  });

  const brokenReset = () => {
    throw new Error('reset failed');
  };

  test.each([
    ['no token', () => Promise.reject(new Error('widget error')), ASK_TEXTS.check_failed],
    ['an answer', async () => 'token', '답입니다.'],
  ])('a reset that throws after %s does not leave the band waiting', async (_, token, text) => {
    const reset = vi.fn(brokenReset);
    setup({ check: async () => ({ token, reset }) });
    await ask();
    expect(reset).toHaveBeenCalledTimes(1);
    expect($('.ask-answer').textContent).toBe(text);
    expect(button().textContent).toBe('묻기');
  });

  test('every question takes a new token', async () => {
    const { sent, check } = setup();
    await ask();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await ask();
    expect(sent().map((s) => s.token)).toEqual(['token-1', 'token-2']);
    expect(check.reset).toHaveBeenCalledTimes(2);
    expect($('.ask-answer').textContent).toBe('답입니다.');
  });

  test('outside text stays text, and only allowed addresses become links', async () => {
    const answer = '<img src=x onerror=alert(1)> [링크](https://evil.com)';
    setup({
      reply: () =>
        json({
          status: 'answered',
          answer,
          sources: [
            { title: '<b>글</b>', url: 'https://blog.g3biz.kr/post' },
            { title: '나쁜 주소', url: 'https://evil.com/' },
            { title: '스크립트', url: 'javascript:alert(1)' },
            { title: '주소 없음' },
          ],
        }),
    });
    await ask('<i>질문</i>');
    expect($('.ask-answer').textContent).toBe(answer);
    expect($('.ask-question span').textContent).toBe('<i>질문</i>');
    expect(document.querySelector('.ask img, .ask i, .ask-sources b, .ask-answer a')).toBeNull();
    const parts = [...$('.ask-sources').children];
    expect(parts.map((p) => p.textContent)).toEqual(['근거:', '<b>글</b>', '나쁜 주소', '스크립트', '주소 없음']);
    const links = [...document.querySelectorAll('.ask-sources a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://blog.g3biz.kr/post']);
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
  });

  test('sources of an earlier answer do not stay', async () => {
    let n = 0;
    setup({ reply: () => json({ status: 'answered', answer: '답', sources: [{ title: `글 ${++n}` }] }) });
    await ask();
    await ask();
    expect($('.ask-sources').textContent).toBe('근거:글 2');
  });

  test('a result moves neither the focus nor the page', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    setup();
    button().focus();
    await ask();
    expect(document.activeElement).toBe(button());
    expect(scrolled).not.toHaveBeenCalled();
  });

  test('keeps the question out of the console, the address and storage', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m));
    const { posts } = setup({ reply: () => Promise.reject(new TypeError('비밀 질문')) });
    await ask('비밀 질문');
    for (const log of logs) expect(log).not.toHaveBeenCalled();
    expect(posts[0].url).toBe(`${ENDPOINT}/ask`);
    expect(location.href).not.toContain('?');
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });
});

describe('closing and cleaning up', () => {
  test('닫기 clears the result and moves to the input without scrolling', async () => {
    setup();
    await ask();
    const focus = vi.spyOn(input(), 'focus');
    $('.ask-close').click();
    for (const part of ['.ask-question', '.ask-answer', '.ask-sources', '.ask-contacts', '.ask-foot']) {
      expect($(part).hidden, part).toBe(true);
    }
    expect(band().classList.contains('has-answer')).toBe(false);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  test('after cleanup the band no longer reacts', async () => {
    const { cleanup, load, posts } = setup();
    cleanup();
    input().focus();
    $('[data-example]').click();
    input().value = '질문';
    $<HTMLFormElement>('.ask-form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(load).not.toHaveBeenCalled();
    expect(posts).toHaveLength(0);
  });

  test('cleanup aborts a running request and ignores the late reply', async () => {
    let answer!: (res: Response) => void;
    // Deaf to the abort, so that the reply does arrive late.
    const { cleanup, posts } = setup({ reply: () => new Promise((resolve) => (answer = resolve)) });
    await ask();
    cleanup();
    expect(posts[0].init.signal?.aborted).toBe(true);
    answer(json(answered));
    await flush();
    expect($('.ask-answer').hidden).toBe(true);
  });

  test('cleanup while the check is still loading does not start it', async () => {
    let give!: (check: HumanCheck) => void;
    const late = { token: vi.fn(async () => 'token'), reset: vi.fn() };
    const { cleanup, posts } = setup({ check: () => new Promise((resolve) => (give = resolve)) });
    await ask();
    cleanup();
    give(late);
    await flush();
    expect(late.token).not.toHaveBeenCalled();
    expect(posts).toHaveLength(0);
  });

  test('cleanup while the token is still coming sends nothing', async () => {
    let give!: (token: string) => void;
    const slow = { token: () => new Promise<string>((resolve) => (give = resolve)), reset: vi.fn() };
    const { cleanup, posts } = setup({ check: async () => slow });
    await ask();
    cleanup();
    give('late-token');
    await flush();
    expect(posts).toHaveLength(0);
  });
});

describe('status', () => {
  test('{ on: false } removes the band and cleans up', async () => {
    const { load } = setup({ status: () => json({ on: false }) });
    const field = input();
    await flush();
    expect(document.querySelector('.ask')).toBeNull();
    field.click();
    expect(load).not.toHaveBeenCalled();
  });

  test.each([
    ['a network failure', () => Promise.reject(new TypeError('offline'))],
    ['an unreadable body', () => new Response('<html>', { status: 500 })],
    ['another shape', () => json(null)],
    ['on', () => json({ on: true })],
  ])('%s leaves the band', async (_, status) => {
    setup({ status });
    await flush();
    expect(document.querySelector('.ask')).not.toBeNull();
  });
});

describe('turnstileCheck', () => {
  const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  type Options = Record<string, any>;
  let scripts: HTMLScriptElement[];

  function fakeTurnstile() {
    let options!: Options;
    const api = {
      render: vi.fn((_: HTMLElement, o: Options) => {
        options = o;
        return 'widget-1';
      }),
      execute: vi.fn(),
      reset: vi.fn(),
    };
    return { api, options: () => options };
  }
  const install = (api: unknown) => ((window as any).turnstile = api);

  /** The script element is caught before it reaches the page, so nothing is ever fetched. */
  beforeEach(() => {
    scripts = [];
    vi.spyOn(document.head, 'append').mockImplementation((...nodes) => {
      scripts.push(...(nodes as HTMLScriptElement[]));
    });
  });
  afterEach(() => delete (window as any).turnstile);

  async function loaded() {
    const fake = fakeTurnstile();
    const load = turnstileCheck(document, 'test-key')();
    install(fake.api);
    scripts[0].dispatchEvent(new Event('load'));
    return { ...fake, check: await load };
  }

  /** Settles to the token, or to 'failed'. */
  function outcome(check: HumanCheck) {
    const seen: string[] = [];
    check.token().then(
      (token) => seen.push(token),
      () => seen.push('failed'),
    );
    return seen;
  }

  test('adds the script only when called, then renders a hidden-until-needed widget', async () => {
    const load = turnstileCheck(document, 'test-key');
    expect(scripts).toHaveLength(0);
    const fake = fakeTurnstile();
    const check = load();
    expect(scripts.map((s) => s.src)).toEqual([SCRIPT]);
    install(fake.api);
    scripts[0].dispatchEvent(new Event('load'));
    await check;
    expect(fake.api.render.mock.calls[0][0]).toBe($('.ask-check'));
    expect(fake.options()).toMatchObject({
      sitekey: 'test-key',
      action: 'ask',
      execution: 'execute',
      appearance: 'interaction-only',
    });
    expect(fake.api.execute).not.toHaveBeenCalled();
  });

  test.each([
    ['an error', () => scripts[0].dispatchEvent(new Event('error'))],
    ['no answer in time', () => vi.advanceTimersByTimeAsync(15_000)],
  ])('%s while loading rejects, and it can be tried again', async (_, fail) => {
    const load = turnstileCheck(document, 'test-key');
    const first = expect(load()).rejects.toThrow();
    await fail();
    await first;
    const second = load();
    expect(scripts).toHaveLength(2);
    install(fakeTurnstile().api);
    scripts[1].dispatchEvent(new Event('load'));
    await expect(second).resolves.toBeDefined();
  });

  test('a widget that has not run is not reset', async () => {
    const { api, options, check } = await loaded();
    check.reset();
    const first = outcome(check);
    expect(api.reset).not.toHaveBeenCalled();
    options().callback('one');
    await flush();

    // After a reply: reset once, and the next token starts from the fresh widget.
    check.reset();
    check.reset();
    const second = outcome(check);
    expect(api.reset).toHaveBeenCalledTimes(1);
    expect(api.execute).toHaveBeenCalledTimes(2);
    options().callback('two');
    await flush();
    expect([...first, ...second]).toEqual(['one', 'two']);
  });

  test('each token is a new run of the widget', async () => {
    const { api, options, check } = await loaded();
    const first = outcome(check);
    expect(api.execute).toHaveBeenLastCalledWith($('.ask-check'));
    options().callback('one');
    await flush();
    const second = outcome(check);
    options().callback('two');
    await flush();
    expect([...first, ...second]).toEqual(['one', 'two']);
    // No reply in between, yet the used widget is reset before it runs again.
    expect(api.reset.mock.calls).toEqual([['widget-1']]);
    expect(api.execute).toHaveBeenCalledTimes(2);
    expect(api.reset.mock.invocationCallOrder[0]).toBeGreaterThan(api.execute.mock.invocationCallOrder[0]);
    expect(api.reset.mock.invocationCallOrder[0]).toBeLessThan(api.execute.mock.invocationCallOrder[1]);
  });

  test.each(['error-callback', 'timeout-callback', 'unsupported-callback'])('%s rejects', async (name) => {
    const { options, check } = await loaded();
    const seen = outcome(check);
    options()[name]('300010');
    await flush();
    expect(seen).toEqual(['failed']);
  });

  test('an error before the first token makes the next one start from a reset widget', async () => {
    const { api, options, check } = await loaded();
    options()['error-callback']('300010');
    const seen = outcome(check);
    expect(api.reset.mock.calls).toEqual([['widget-1']]);
    expect(api.execute).toHaveBeenCalledTimes(1);
    expect(api.reset.mock.invocationCallOrder[0]).toBeLessThan(api.execute.mock.invocationCallOrder[0]);
    options().callback('one');
    await flush();
    expect(seen).toEqual(['one']);
  });

  test('an unsupported browser keeps failing', async () => {
    const { options, check } = await loaded();
    options()['unsupported-callback']();
    const seen = outcome(check);
    await flush();
    expect(seen).toEqual(['failed']);
  });

  test('a token that expires before it arrives is renewed', async () => {
    const { api, options, check } = await loaded();
    const seen = outcome(check);
    options()['expired-callback']();
    expect(api.reset).toHaveBeenCalledTimes(1);
    expect(api.execute).toHaveBeenCalledTimes(2);
    options().callback('fresh');
    await flush();
    expect(seen).toEqual(['fresh']);
  });

  test('a silent widget does not leave a question hanging', async () => {
    const { check } = await loaded();
    const seen = outcome(check);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(seen).toEqual(['failed']);
  });

  test('a visitor solving a challenge is given the time', async () => {
    const { options, check } = await loaded();
    const seen = outcome(check);
    options()['before-interactive-callback']();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(seen).toEqual([]);
    options()['after-interactive-callback']();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(seen).toEqual(['failed']);
  });
});
