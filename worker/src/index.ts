import type { AskReply } from '../../src/data/ask';
import { generate } from './answer';
import { readAskBody, runAsk, type Deps } from './ask';
import { claudeCaller } from './claude';
import { readConfig, readList, type Env } from './config';
import { dayKey } from './counter';
import { searchDocs } from './search';
import { d1Store } from './store';
import { verifyTurnstile } from './turnstile';

export { DailyCounter } from './counter';

/** CORS headers; only a configured origin may read the response. */
function cors(request: Request, env: Env): Headers {
  // Read straight from the public variable: /status must stay readable when the config is incomplete.
  const headers = new Headers({ Vary: 'Origin' });
  const origin = request.headers.get('Origin');
  if (origin && readList(env.ASK_ORIGINS).includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  }
  return headers;
}

/** The config and bindings when asking is switched on and complete, else null. Call it once a request: it may log. */
function ready(env: Env) {
  const { config, invalid } = readConfig(env);
  const { COUNTER, DB, SEARCH } = env;
  if (config?.enabled && COUNTER && DB && SEARCH) return { config, COUNTER, DB, SEARCH };
  // Switched on and still not answering: say why, with names only.
  if (env.ASK_ENABLED === 'true') {
    const unbound = Object.entries({ COUNTER, DB, SEARCH }).flatMap(([name, binding]) => (binding ? [] : [name]));
    console.error(`ask: missing or invalid: ${[...invalid, ...unbound].join(', ')}`);
  }
  return null;
}

/** The real parts behind runAsk. */
function liveDeps(env: Env, { config, COUNTER, DB, SEARCH }: NonNullable<ReturnType<typeof ready>>): Deps {
  // readConfig has checked that both keys are there.
  const call = claudeCaller(env.ANTHROPIC_API_KEY!.trim());
  const secret = env.TURNSTILE_SECRET_KEY!.trim();
  return {
    verify: (token, ip, signal) => verifyTurnstile(token, ip, secret, config.hostnames, signal),
    take: async (ip) => {
      const counter = COUNTER.get(COUNTER.idFromName(dayKey(new Date())));
      return counter.take(ip, { visitor: config.visitorLimit, site: config.siteLimit });
    },
    search: (question) => searchDocs(SEARCH, question, config.threshold),
    generate: (question, chunks, signal) => generate(call, config, question, chunks, signal),
    store: d1Store(DB),
    now: () => new Date(),
    reuse: true,
  };
}

const STATUS_CODES: Record<AskReply['status'], number> = {
  answered: 200,
  not_found: 200,
  check_failed: 403,
  visitor_limit: 429,
  unavailable: 503,
};

const send = (reply: AskReply, headers: Headers): Response =>
  Response.json(reply, { status: STATUS_CODES[reply.status], headers });

/** POST /ask: origin, then the switch, then the input, then the flow itself. */
async function ask(request: Request, env: Env, ctx: ExecutionContext, headers: Headers): Promise<Response> {
  headers.set('Cache-Control', 'no-store');
  if (!headers.has('Access-Control-Allow-Origin')) return new Response(null, { status: 403, headers });
  if (request.method !== 'POST') {
    headers.set('Allow', 'POST, OPTIONS');
    return new Response(null, { status: 405, headers });
  }

  const on = ready(env);
  if (!on) return send({ status: 'unavailable' }, headers);

  const body = await readAskBody(request);
  if (!body) return Response.json({ status: 'bad_request' }, { status: 400, headers });

  // Only Cloudflare's own header: anyone can send X-Forwarded-For.
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const { reply, after } = await runAsk({ ...body, ip }, on.config, liveDeps(env, on));
  ctx.waitUntil(after());
  return send(reply, headers);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const headers = cors(request, env);

    if (request.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Content-Type');
      return new Response(null, { status: 204, headers });
    }

    const { pathname } = new URL(request.url);
    if (pathname === '/ask') return ask(request, env, ctx, headers);

    if (request.method === 'GET' && pathname === '/status') {
      headers.set('Cache-Control', 'max-age=60');
      return Response.json({ on: ready(env) !== null }, { headers });
    }

    return new Response(null, { status: 404, headers });
  },

  /** Daily clean-up. It runs even when asking is off: old rows must still go. */
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    // Throw, so that a missing binding shows up as a failed run.
    if (!env.DB) throw new Error('The DB binding is missing: nothing was purged.');
    await d1Store(env.DB).purge(new Date(controller.scheduledTime));
  },
};
