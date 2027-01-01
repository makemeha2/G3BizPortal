/**
 * The ask band (.ask, built by Ask.astro): sends one question to the ask Worker
 * and shows the reply inside the band.
 *
 * - the human check is loaded at the first press, never with the page
 * - a token is taken at each submit, and the check is reset after each reply
 * - everything from outside goes in as text; only allowed addresses become links
 * - the band is removed when the Worker says asking is switched off
 */
import { ASK_TEXTS, isAllowedLink, type AskReply, type AskSource } from '../data/ask';

export interface HumanCheck {
  /** A new token. Rejects when the check cannot give one. */
  token(): Promise<string>;
  reset(): void;
}

const REPLY_LIMIT_MS = 20_000;
const SCRIPT_LIMIT_MS = 15_000;
const TOKEN_LIMIT_MS = 30_000;
const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

const UNAVAILABLE: AskReply = { status: 'unavailable' };
const WITH_CONTACTS: ReadonlyArray<AskReply['status']> = ['not_found', 'visitor_limit', 'unavailable'];

function isSource(value: unknown): value is AskSource {
  const { title, url } = (value ?? {}) as { title?: unknown; url?: unknown };
  return typeof title === 'string' && (url === undefined || typeof url === 'string');
}

/** The Worker's reply; anything else reads as unavailable. */
function readReply(body: unknown): AskReply {
  const { status, answer, sources } = (body ?? {}) as Record<string, unknown>;
  if (status === 'answered') {
    return typeof answer === 'string' && Array.isArray(sources) && sources.every(isSource)
      ? { status, answer, sources }
      : UNAVAILABLE;
  }
  if (status === 'not_found' || status === 'check_failed' || status === 'visitor_limit') return { status };
  return UNAVAILABLE;
}

/** A reset that fails must not leave the band waiting, or lose a reply that is already there. */
function safeReset(check: HumanCheck): void {
  try {
    check.reset();
  } catch {
    // The next token() resets the widget again.
  }
}

/** Wires up the band; returns a function that removes the listeners again. */
export function initAsk(
  doc: Document,
  opts: { endpoint: string; check: () => Promise<HumanCheck>; fetch?: typeof fetch; timeoutMs?: number },
): () => void {
  const found = doc.querySelector<HTMLElement>('.ask');
  if (!found) return () => {};
  const band = found;
  const part = <T extends HTMLElement = HTMLElement>(selector: string) => band.querySelector<T>(selector)!;

  const form = part<HTMLFormElement>('.ask-form');
  const input = part<HTMLInputElement>('.ask-input');
  const button = part('.ask-submit');
  const result = part('.ask-result');
  const question = part('.ask-question');
  const answer = part('.ask-answer');
  const sources = part('.ask-sources');
  const contacts = part('.ask-contacts');
  const foot = part('.ask-foot');
  const disclaimer = part('.ask-disclaimer');
  const idleLabel = button.textContent;

  // Tells screen readers about the wait; sighted visitors read it on the button.
  const announce = doc.createElement('span');
  announce.className = 'visually-hidden';
  result.prepend(announce);

  const send = opts.fetch ?? fetch.bind(globalThis);
  const listeners = new AbortController();
  const { signal } = listeners;
  let loading: Promise<HumanCheck> | null = null;
  let running: AbortController | null = null;
  let waiting = false;

  /** The check, loaded once. A failed load is forgotten, so that a later submit tries again. */
  function load(): Promise<HumanCheck> {
    band.classList.add('is-used');
    loading ??= opts.check().catch((error: unknown) => {
      loading = null;
      throw error;
    });
    return loading;
  }

  function firstPress(): void {
    // A failure is shown at the submit, not here.
    if (!band.classList.contains('is-used')) load().catch(() => {});
  }

  function setWaiting(on: boolean): void {
    waiting = on;
    button.textContent = on ? ASK_TEXTS.waiting : idleLabel;
    // Not `disabled`: that would drop the keyboard focus.
    if (on) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
    announce.textContent = on ? ASK_TEXTS.waiting : '';
  }

  function clear(): void {
    for (const el of [question, answer, sources, contacts, foot]) el.hidden = true;
    band.classList.remove('has-answer');
  }

  function sourceNode({ title, url }: AskSource): HTMLElement {
    const link = url !== undefined && isAllowedLink(url);
    const node = doc.createElement(link ? 'a' : 'span');
    node.textContent = title;
    if (link) {
      node.setAttribute('href', url);
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
    return node;
  }

  /** All parts at once: the live region is read as a whole. */
  function show(asked: string, reply: AskReply): void {
    const list = reply.status === 'answered' ? reply.sources : [];
    question.querySelector('span')!.textContent = asked;
    answer.textContent = reply.status === 'answered' ? reply.answer : ASK_TEXTS[reply.status];
    sources.replaceChildren(sources.firstElementChild!, ...list.map(sourceNode)); // keeps '근거:'
    sources.hidden = list.length === 0;
    contacts.hidden = !WITH_CONTACTS.includes(reply.status);
    disclaimer.hidden = reply.status !== 'answered';
    question.hidden = answer.hidden = foot.hidden = false;
    band.classList.add('has-answer');
  }

  async function replyTo(asked: string): Promise<AskReply> {
    let check: HumanCheck | undefined;
    let token: string;
    try {
      check = await load();
      if (signal.aborted) return UNAVAILABLE; // cleaned up meanwhile: do not start the widget
      token = await check.token();
    } catch {
      if (check) safeReset(check);
      return { status: 'check_failed' };
    }
    if (signal.aborted) return UNAVAILABLE; // cleaned up meanwhile: send nothing

    // The limit starts here: the time a visitor spends on the check does not count.
    const request = (running = new AbortController());
    const timer = setTimeout(() => request.abort(), opts.timeoutMs ?? REPLY_LIMIT_MS);
    try {
      const response = await send(`${opts.endpoint}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: asked, token }),
        signal: request.signal,
      });
      return readReply(await response.json()); // whatever the HTTP status is
    } catch {
      return UNAVAILABLE;
    } finally {
      clearTimeout(timer);
      safeReset(check);
    }
  }

  input.addEventListener('focus', firstPress, { signal });
  input.addEventListener('click', firstPress, { signal });
  input.addEventListener('keydown', (e) => {
    // The Enter that ends a Hangul syllable must not submit. Some browsers only mark it with 229.
    if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault();
  }, { signal });

  for (const example of band.querySelectorAll<HTMLElement>('[data-example]')) {
    example.addEventListener('click', () => {
      firstPress();
      input.value = example.textContent?.trim() ?? '';
      input.focus({ preventScroll: true });
    }, { signal });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const asked = input.value.trim();
    if (!asked) {
      firstPress();
      input.focus();
      return;
    }
    if (waiting) return;
    setWaiting(true);
    clear();
    const reply = await replyTo(asked);
    if (signal.aborted) return;
    setWaiting(false);
    show(asked, reply);
  }, { signal });

  part('.ask-close').addEventListener('click', () => {
    clear();
    input.focus({ preventScroll: true });
  }, { signal });

  function cleanUp(): void {
    listeners.abort();
    running?.abort();
    announce.remove();
  }

  // Focused before this script ran: there will be no focus event.
  if (doc.activeElement === input) firstPress();

  // In the background. Only a clear "off" removes the band; a failed check leaves it.
  send(`${opts.endpoint}/status`, { signal })
    .then((response) => response.json())
    .then((body: { on?: unknown } | null) => {
      if (signal.aborted || body?.on !== false) return;
      cleanUp();
      band.remove();
    })
    .catch(() => {});

  return cleanUp;
}

/* ---------- the human check (Cloudflare Turnstile) ---------- */

interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string | undefined;
  execute(container: HTMLElement): void;
  reset(widgetId: string): void;
}

/** Adds Turnstile's script unless it is already there. */
function loadTurnstile(doc: Document): Promise<Turnstile> {
  const api = () => (doc.defaultView as (Window & { turnstile?: Turnstile }) | null)?.turnstile;
  const present = api();
  if (present) return Promise.resolve(present);

  return new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('Turnstile did not load'));
    };
    const timer = setTimeout(fail, SCRIPT_LIMIT_MS);
    script.addEventListener('load', () => {
      const loaded = api();
      if (!loaded) return fail();
      clearTimeout(timer);
      resolve(loaded);
    });
    script.addEventListener('error', fail);
    script.src = TURNSTILE_SCRIPT;
    script.async = true;
    doc.head.append(script);
  });
}

/** Returns the loader that initAsk calls at the first press. The widget sits in .ask-check. */
export function turnstileCheck(doc: Document, siteKey: string): () => Promise<HumanCheck> {
  return async () => {
    const turnstile = await loadTurnstile(doc);
    const container = doc.querySelector<HTMLElement>('.ask-check');
    if (!container) throw new Error('No place for the human check');

    let pending: { resolve(token: string): void; reject(error: Error): void } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsupported = false;
    // Whether the widget has run since it was rendered or last reset.
    let used = false;

    /** Ends the current wait: with the token, or without one as a failure. */
    const settle = (token?: string) => {
      clearTimeout(timer);
      if (token) pending?.resolve(token);
      else pending?.reject(new Error('The human check gave no token'));
      pending = null;
    };
    // A silent widget must not leave a question waiting for ever.
    const startLimit = () => {
      clearTimeout(timer);
      timer = setTimeout(() => settle(), TOKEN_LIMIT_MS);
    };
    // A fresh widget is left alone: a reset would throw away what it has prepared.
    const renew = () => {
      if (!used) return;
      turnstile.reset(widgetId);
      used = false;
    };
    // Renew first: a token can be used only once.
    const run = () => {
      renew();
      used = true;
      turnstile.execute(container);
    };

    const widgetId = turnstile.render(container, {
      sitekey: siteKey,
      action: 'ask',
      execution: 'execute',
      appearance: 'interaction-only',
      // Retries and refreshes happen only when the next token is asked for.
      retry: 'never',
      'refresh-expired': 'never',
      'refresh-timeout': 'never',
      'response-field': false,
      callback: (token: string) => settle(token),
      'error-callback': () => {
        // It may come before the first run too, and then the widget also needs a reset.
        used = true;
        settle();
        return true; // handled here: Turnstile need not log it
      },
      'timeout-callback': () => settle(),
      'unsupported-callback': () => {
        unsupported = true;
        settle();
      },
      'expired-callback': () => {
        if (pending) run();
      },
      // While the visitor is solving a challenge there is no limit of our own.
      'before-interactive-callback': () => clearTimeout(timer),
      'after-interactive-callback': () => {
        if (pending) startLimit();
      },
    }) as string;
    if (widgetId === undefined) throw new Error('The human check could not be shown');

    return {
      token: () =>
        new Promise<string>((resolve, reject) => {
          settle(); // an earlier wait gets nothing more
          if (unsupported) return reject(new Error('This browser cannot run the human check'));
          pending = { resolve, reject };
          startLimit();
          run();
        }),
      reset: () => {
        settle();
        renew();
      },
    };
  };
}
