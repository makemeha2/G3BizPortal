// The Worker the eval command runs on this PC with wrangler.eval.jsonc. It is
// never deployed, and index.ts never imports it: the checks it skips have no way
// around them in the real Worker.

import { generate, type Draft } from './answer';
import { runAsk, type Deps } from './ask';
import { claudeCaller, ClaudeError, type CallClaude } from './claude';
import type { Config } from './config';
import type { EvalReply, EvalRequest } from './eval-types';
import { searchDocs, type Chunk } from './search';
import type { Result, Store } from './store';
import { parseBanned } from './text';

interface EvalEnv {
  SEARCH?: AiSearchInstance;
  ANTHROPIC_API_KEY?: string;
  BANNED_WORDS?: string;
  /** Made up by the eval command for one run. */
  EVAL_TOKEN?: string;
}

const kindOf = (error: unknown): string => {
  if (error instanceof ClaudeError) return `ClaudeError ${error.type}${error.status ? ` ${error.status}` : ''}`;
  return error instanceof Error ? error.constructor.name : typeof error;
};

async function evaluate(input: EvalRequest, env: Required<EvalEnv>, banned: string[]): Promise<EvalReply> {
  const { question, model, effort, threshold } = input;
  const config: Config = {
    enabled: true,
    model,
    effort,
    threshold,
    banned,
    // Not used: the checks they serve always pass here.
    visitorLimit: 1,
    siteLimit: 1,
    origins: [],
    hostnames: [],
  };

  let chunks: Chunk[] = [];
  let draft: Draft | undefined;
  let written: string | null = null;
  let failure: string | undefined;
  let result: Result | null = null;
  const tokens = { input: 0, output: 0 };

  const claude = claudeCaller(env.ANTHROPIC_API_KEY);
  const call: CallClaude = async (body, signal) => {
    const message = await claude(body, signal);
    tokens.input += message.usage?.input_tokens ?? 0;
    tokens.output += message.usage?.output_tokens ?? 0;
    // Kept here: a refused, cut or unsourced answer never leaves `generate`.
    written = message.content.map((block) => (block.type === 'text' ? (block.text ?? '') : '')).join('').trim();
    return message;
  };

  /** Records why a part failed; runAsk itself only reports that one did. */
  const noting = async <T>(part: () => Promise<T>): Promise<T> => {
    try {
      return await part();
    } catch (error) {
      failure = kindOf(error);
      throw error;
    }
  };

  const store: Store = {
    docsVersion: async () => '',
    findAnswer: async () => null,
    saveAnswer: async () => {},
    saveHistory: async (history) => void (result = history.result),
    purge: async () => {},
  };
  const deps: Deps = {
    verify: async () => true,
    take: async () => 'ok',
    search: async (asked) => (chunks = await noting(() => searchDocs(env.SEARCH, asked, threshold))),
    generate: async (asked, found, signal) =>
      (draft = await noting(() => generate(call, config, asked, found, signal))),
    store,
    now: () => new Date(),
    reuse: false,
  };

  const started = Date.now();
  const { reply, after } = await runAsk({ question, token: 'eval', ip: '' }, config, deps);
  const ms = Date.now() - started;
  await after();

  // Set inside the callbacks above, which the type checker does not follow.
  const saved = result as Result | null;
  const drafted = draft as Draft | undefined;
  if (saved === 'error') failure ??= 'timeout';
  return {
    status: reply.status,
    result: saved,
    answer: reply.status === 'answered' ? reply.answer : null,
    draft: written,
    sources: drafted?.kind === 'answer' ? drafted.sources : [],
    chunks: chunks.map(({ title, score }) => ({ title, score })),
    ms,
    tokens,
    ...(failure ? { failure } : {}),
  };
}

export default {
  async fetch(request: Request, env: EvalEnv): Promise<Response> {
    // Without the token this is not there at all.
    if (!env.EVAL_TOKEN || request.headers.get('x-eval-token') !== env.EVAL_TOKEN) {
      return new Response(null, { status: 404 });
    }
    // Never evaluate with a check missing.
    const banned = parseBanned(env.BANNED_WORDS ?? '');
    if (!env.SEARCH || !env.ANTHROPIC_API_KEY || !banned.length) return new Response(null, { status: 500 });
    // The command asks this until the Worker is up.
    if (request.method === 'GET') return new Response('ready');
    return Response.json(await evaluate(await request.json<EvalRequest>(), env as Required<EvalEnv>, banned));
  },
};
