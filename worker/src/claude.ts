export interface ClaudeMessage {
  stop_reason: string;
  content: {
    type: string;
    text?: string;
    citations?: { type: string; search_result_index?: number }[];
  }[];
  usage: { input_tokens: number; output_tokens: number };
}

export type CallClaude = (body: object, signal: AbortSignal) => Promise<ClaudeMessage>;

/**
 * Why a call gave no answer. It carries no key, request or response text, so it
 * is safe to record. `status` is the HTTP status where one led to the error; it
 * is absent for `aborted`, for a stop reason and when no response arrived.
 */
export class ClaudeError extends Error {
  override name = 'ClaudeError';

  constructor(
    readonly type: string,
    readonly status?: number,
    readonly requestId?: string,
  ) {
    super(`Claude call failed: ${type}${status === undefined ? '' : ` (${status})`}`);
  }
}

const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const DEFAULT_WAIT = 500;
const MAX_WAIT = 2000;

/** One try: the message, or the error and whether trying again may help. */
type Attempt = { message: ClaudeMessage } | { error: ClaudeError; retry: boolean; wait: number };

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const isMessage = (value: unknown): value is ClaudeMessage => {
  const message = value as Partial<ClaudeMessage> | null | undefined;
  return typeof message?.stop_reason === 'string' && Array.isArray(message.content);
};

/** `error.type` from an error body, only if it looks like a type name and nothing else. */
const errorType = (body: unknown): string => {
  const type = (body as { error?: { type?: unknown } } | null | undefined)?.error?.type;
  return typeof type === 'string' && /^[a-z_]{1,50}$/.test(type) ? type : 'http_error';
};

const shouldRetry = ({ status, headers }: Response): boolean => {
  const told = headers.get('x-should-retry');
  if (told === 'true' || told === 'false') return told === 'true';
  return status === 408 || status === 409 || status === 429 || status >= 500;
};

/** Milliseconds to wait: `retry-after` in seconds or as a date, else the default. */
const retryWait = (headers: Headers): number => {
  const after = headers.get('retry-after')?.trim();
  if (!after) return DEFAULT_WAIT;
  const wait = /^\d+(\.\d+)?$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now();
  return Number.isNaN(wait) ? DEFAULT_WAIT : Math.max(wait, 0);
};

/** Waits, or returns early when the signal aborts. */
const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });

/** Calls the Messages API with `fetch`, trying a second time when that may help. */
export function claudeCaller(apiKey: string, fetcher: typeof fetch = fetch): CallClaude {
  async function attempt(body: string, signal: AbortSignal): Promise<Attempt> {
    let response: Response | undefined;
    let text: string;
    try {
      response = await fetcher(ENDPOINT, {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2026-10-21', 'content-type': 'application/json' },
        body,
        signal,
      });
      text = await response.text();
    } catch {
      // The original error is dropped: its message may describe the request.
      // A lost body after a 200 is not retried: that answer was already paid for.
      const retry = !response || (!response.ok && shouldRetry(response));
      const error = new ClaudeError('connection_error', response?.status, response?.headers.get('request-id') ?? undefined);
      return { error, retry, wait: response ? retryWait(response.headers) : DEFAULT_WAIT };
    }

    const json = parseJson(text);
    const requestId = response.headers.get('request-id') ?? undefined;
    if (!response.ok) {
      const error = new ClaudeError(errorType(json), response.status, requestId);
      return { error, retry: shouldRetry(response), wait: retryWait(response.headers) };
    }
    if (!isMessage(json)) {
      return { error: new ClaudeError('invalid_response', response.status, requestId), retry: false, wait: 0 };
    }
    return { message: json };
  }

  return async (body, signal) => {
    const payload = JSON.stringify(body);
    for (let retried = false; ; retried = true) {
      if (signal.aborted) throw new ClaudeError('aborted');
      const result = await attempt(payload, signal);
      if ('message' in result) return result.message;
      if (signal.aborted) throw new ClaudeError('aborted');
      if (retried || !result.retry || result.wait > MAX_WAIT) throw result.error;
      await sleep(result.wait, signal);
    }
  };
}
