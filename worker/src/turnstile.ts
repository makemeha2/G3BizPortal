const ENDPOINT = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Error codes that tell of our setup or the service, nothing about the visitor. */
const SERVICE_CODES = ['internal-error', 'invalid-input-secret', 'missing-input-secret', 'bad-request'] as const;

/**
 * A reply that is not a verdict on the visitor. It carries no text from the
 * reply, only a code from the list above, so it is safe to record.
 */
export class TurnstileError extends Error {
  override name = 'TurnstileError';

  constructor(readonly code?: (typeof SERVICE_CODES)[number]) {
    super(`Turnstile gave no verdict${code ? `: ${code}` : ''}`);
  }
}

interface Verdict {
  'error-codes'?: unknown;
  success?: unknown;
  action?: unknown;
  hostname?: unknown;
}

/**
 * True when Turnstile passed this token for the question box on one of our
 * hosts. Throws when no verdict arrives, which is not a failed check.
 */
export async function verifyTurnstile(
  token: string,
  ip: string,
  secret: string,
  hostnames: string[],
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set('remoteip', ip);
  const response = await fetcher(ENDPOINT, { method: 'POST', body, signal });
  if (!response.ok) throw new Error(`Turnstile replied ${response.status}`);

  const verdict = (await response.json()) as Verdict | null;
  if (typeof verdict?.success !== 'boolean') throw new TurnstileError();
  if (!verdict.success) {
    const codes = verdict['error-codes'];
    const code = Array.isArray(codes) ? SERVICE_CODES.find((known) => codes.includes(known)) : undefined;
    if (code) throw new TurnstileError(code);
    return false;
  }
  return (
    verdict.action === 'ask' &&
    typeof verdict.hostname === 'string' &&
    hostnames.includes(verdict.hostname)
  );
}
