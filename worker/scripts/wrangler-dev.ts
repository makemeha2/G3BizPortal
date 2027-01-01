// Runs `wrangler dev` for the evaluation Worker and makes sure it stops again.

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Failure } from './private.ts';

const WORKER = join(import.meta.dirname, '..');
const WRANGLER = join(WORKER, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const START_LIMIT = 120_000;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const;

export interface Server {
  url: string;
  stop: () => void;
}

export interface Start {
  /** The Worker's secrets. They reach wrangler only through its environment. */
  secrets: { ANTHROPIC_API_KEY: string; BANNED_WORDS: string; EVAL_TOKEN: string };
  accountId: string;
  config?: string;
  /** Extra `wrangler dev` arguments. */
  args?: string[];
}

const freePort = () =>
  new Promise<number>((done, fail) => {
    const server = createServer().once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => done(port));
    });
  });

export async function startWranglerDev({ secrets, accountId, config = 'wrangler.eval.jsonc', args = [] }: Start): Promise<Server> {
  const port = await freePort();
  const inspector = await freePort();
  // Naming an env file keeps wrangler away from worker/.dev.vars, which would
  // otherwise be used instead of the process environment.
  const folder = mkdtempSync(join(tmpdir(), 'ask-eval-'));
  const envFile = join(folder, 'empty.env');
  writeFileSync(envFile, '');

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...secrets,
    CLOUDFLARE_ACCOUNT_ID: accountId,
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'true',
  };
  // The upload token may not run a Worker: `wrangler login` is used instead.
  delete env.CLOUDFLARE_API_TOKEN;

  const child = spawn(
    process.execPath,
    [
      WRANGLER, 'dev', '--config', config, '--env-file', envFile,
      '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(inspector),
      '--show-interactive-dev-session=false', ...args,
    ],
    // Its output is not shown: it may name the account. Outside Windows it gets
    // its own process group, so that the whole tree can be ended at once.
    { cwd: WORKER, env, stdio: 'ignore', detached: process.platform !== 'win32' },
  );
  let exited = false;
  child.once('exit', () => (exited = true)).once('error', () => (exited = true));

  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (child.pid !== undefined) {
      if (process.platform === 'win32') {
        if (!exited) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // The whole group has ended already.
        }
      }
    }
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      // An empty file in the temp folder may stay behind.
    }
    process.off('exit', stop);
    for (const signal of SIGNALS) process.off(signal, interrupted);
  };
  const interrupted = () => {
    stop();
    process.exit(130);
  };
  process.on('exit', stop);
  for (const signal of SIGNALS) process.on(signal, interrupted);

  const url = `http://127.0.0.1:${port}/`;
  const deadline = Date.now() + START_LIMIT;
  while (!exited && Date.now() < deadline) {
    try {
      const response = await fetch(url, {
        headers: { 'x-eval-token': secrets.EVAL_TOKEN },
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) return { url, stop };
    } catch {
      // Not listening yet.
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  stop();
  throw new Failure(
    '평가용 Worker를 띄우지 못했습니다. worker 폴더에서 npx wrangler login을 확인하고, ' +
      `npx wrangler dev -c ${config} 로 오류 내용을 보세요.`,
  );
}
