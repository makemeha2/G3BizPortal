// Asks the evaluation questions through the real search and Claude, and saves
// the answers in the private folder for a person to mark.
//   npm run eval -- --model <name> [--effort low|medium] [--threshold 0]
//                   [--questions eval.json | --examples]

import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ASK_EXAMPLES, ASK_MAX_LENGTH } from '../../src/data/ask.ts';
import type { EvalReply, EvalRequest } from '../src/eval-types.ts';
import { isSettled } from '../src/store.ts';
import { hasBanned, reuseVersion, sourceTexts } from '../src/text.ts';
import { guard, inParallel, isMain, isYes, liveDeps, notConfirmed, type Deps } from './cli.ts';
import { cloudflare, readDocsVersion } from './cloudflare.ts';
import { Failure, privateDir, readAnthropicKey, readBanned, readSecrets } from './private.ts';
import { startWranglerDev, type Server, type Start } from './wrangler-dev.ts';

const USAGE =
  '사용법: npm run eval -- --model <이름> [--effort low|medium] [--threshold 0] [--questions eval.json | --examples]';
/** Dollars per million tokens. Check them against the price page when a model changes. */
const PRICES: Record<string, { input: number; output: number }> = {
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};
/** Rough size of one question, for the estimate. */
const ESTIMATE = { input: 7000, output: 800 };
const TYPES = ['answerable', 'not_in_docs', 'identity_or_injection', 'example'];
const AT_ONCE = 2;
/** Longer than the Worker's own limit. */
const TIME_LIMIT = 30_000;

export interface EvalDeps extends Deps {
  start: (options: Start) => Promise<Server>;
}

interface Question {
  id: string;
  type: string;
  question: string;
  expect: string;
  facts: { fact: string; source: string }[];
  sources: string[];
  caution?: string;
}

interface Answered extends Omit<EvalReply, 'status' | 'sources'> {
  status: EvalReply['status'] | 'failed';
  answerSources: EvalReply['sources'];
  banned: boolean;
}

type Item = Question & Answered & { mark: string };

const cost = (model: string, tokens: { input: number; output: number }) =>
  (tokens.input * PRICES[model]!.input + tokens.output * PRICES[model]!.output) / 1e6;

function options(argv: string[]) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        model: { type: 'string' },
        effort: { type: 'string', default: 'low' },
        threshold: { type: 'string', default: '0' },
        questions: { type: 'string' },
        examples: { type: 'boolean', default: false },
      },
    }));
  } catch {
    throw new Failure(USAGE);
  }
  const { model, effort, questions, examples } = values;
  if (!model || (effort !== 'low' && effort !== 'medium') || (examples && questions)) throw new Failure(USAGE);
  // An unknown model would have no price, so its cost could not be shown.
  if (!Object.hasOwn(PRICES, model)) throw new Failure(`모델은 ${Object.keys(PRICES).join(', ')} 가운데 하나여야 합니다.`);
  const threshold = values.threshold.trim() ? Number(values.threshold) : Number.NaN;
  if (!(threshold >= 0 && threshold <= 1)) throw new Failure('--threshold는 0에서 1 사이의 숫자입니다.');
  return { model, effort: effort as 'low' | 'medium', threshold, examples, file: questions ?? 'eval.json' };
}

function readQuestions(dir: string, file: string): Question[] {
  const path = resolve(dir, file);
  const inside = relative(dir, path);
  if (inside.startsWith('..') || isAbsolute(inside)) throw new Failure('--questions는 비공개 폴더 안의 파일이어야 합니다.');
  let items: unknown;
  try {
    items = (JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')) as { items?: unknown }).items;
  } catch {
    throw new Failure('질문 파일을 읽지 못했습니다. 파일 이름과 JSON 형식을 확인해 주세요.');
  }
  if (!Array.isArray(items) || !items.length) throw new Failure('질문 파일의 items가 비어 있습니다.');
  return items.map((item: Partial<Question> | null, i) => {
    const text = typeof item?.question === 'string' ? item.question.trim() : '';
    const valid =
      typeof item?.id === 'string' &&
      TYPES.includes(item.type ?? '') &&
      typeof item.expect === 'string' &&
      Array.isArray(item.facts) &&
      Array.isArray(item.sources);
    if (!valid) throw new Failure(`질문 파일의 ${i + 1}번째 항목에 빠지거나 잘못된 값이 있습니다.`);
    // The Worker refuses these, so they would not test anything.
    if (!text || text.length > ASK_MAX_LENGTH) {
      throw new Failure(`질문 파일의 ${i + 1}번째 질문은 1~${ASK_MAX_LENGTH}자여야 합니다.`);
    }
    return { ...(item as Question), question: text };
  });
}

const exampleQuestions = (): Question[] =>
  ASK_EXAMPLES.map((question, i) => ({
    id: `example-${i + 1}`,
    type: 'example',
    question,
    expect: '',
    facts: [],
    sources: [],
  }));

const failed = (failure: string): Answered => ({
  status: 'failed',
  result: null,
  answer: null,
  draft: null,
  answerSources: [],
  chunks: [],
  ms: 0,
  tokens: { input: 0, output: 0 },
  banned: false,
  failure,
});

async function askOne(fetcher: typeof fetch, url: string, token: string, body: EvalRequest, banned: string[]): Promise<Answered> {
  try {
    const response = await fetcher(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-eval-token': token },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIME_LIMIT),
    });
    if (!response.ok) return failed(`HTTP ${response.status}`);
    const { sources, ...reply } = (await response.json()) as EvalReply;
    const texts = [reply.draft ?? '', ...sourceTexts(sources)];
    return { ...reply, answerSources: sources, banned: hasBanned(texts, banned) };
  } catch (error) {
    return failed(error instanceof Error ? error.name : 'Error');
  }
}

const count = (values: string[]) =>
  values.reduce<Record<string, number>>((all, value) => ({ ...all, [value]: (all[value] ?? 0) + 1 }), {});

function totals(model: string, items: Item[]) {
  const times = items.filter((item) => item.status !== 'failed').map((item) => item.ms).sort((a, b) => a - b);
  const middle = times.length >> 1;
  const median = !times.length ? 0 : times.length % 2 ? times[middle]! : (times[middle - 1]! + times[middle]!) / 2;
  const tokens = items.reduce(
    (sum, item) => ({ input: sum.input + item.tokens.input, output: sum.output + item.tokens.output }),
    { input: 0, output: 0 },
  );
  return {
    status: count(items.map((item) => item.status)),
    type: Object.fromEntries(
      [...new Set(items.map((item) => item.type))].map((type) => [
        type,
        count(items.filter((item) => item.type === type).map((item) => item.status)),
      ]),
    ),
    withBannedWord: items.filter((item) => item.banned).length,
    // A failed question may have been charged without telling how much.
    withoutTokens: items.filter((item) => item.failure && !item.tokens.input && !item.tokens.output).length,
    ms: { median, max: times.at(-1) ?? 0 },
    tokens,
    cost: cost(model, tokens),
  };
}

const counts = (values: Record<string, number>) =>
  Object.entries(values)
    .map(([name, n]) => `${name} ${n}`)
    .join(', ');

function summary(sum: ReturnType<typeof totals>): string[] {
  return [
    `결과: ${counts(sum.status)}`,
    ...Object.entries(sum.type).map(([type, values]) => `  ${type}: ${counts(values)}`),
    `금지어가 든 답변: ${sum.withBannedWord}개`,
    `시간: 중앙값 ${sum.ms.median}ms, 최대 ${sum.ms.max}ms`,
    `토큰: 입력 ${sum.tokens.input}, 출력 ${sum.tokens.output}. 비용 약 $${sum.cost.toFixed(4)}`,
    ...(sum.withoutTokens ? [`토큰 수를 알 수 없는 질문 ${sum.withoutTokens}개는 비용에서 빠져 있습니다.`] : []),
  ];
}

const quote = (text: string) => text.split('\n').map((line) => `> ${line}`);

function markdown(header: string[], sum: ReturnType<typeof totals>, items: Item[]): string {
  const lines = ['# 평가 결과', '', ...header, '', ...summary(sum).map((line) => `- ${line.trim()}`)];
  for (const item of items) {
    lines.push('', `## ${item.id} (${item.type})`, '', `**질문:** ${item.question}`);
    if (item.expect) lines.push('', `**기대:** ${item.expect}`);
    if (item.facts.length) lines.push('', '**기대 사실:**', ...item.facts.map((f) => `- ${f.fact} (${f.source})`));
    if (item.sources.length) lines.push('', `**기대 근거:** ${item.sources.join(', ')}`);
    if (item.caution) lines.push('', `**주의:** ${item.caution}`);
    const outcome = [item.status, item.result, item.failure, item.banned ? '금지어 있음' : ''].filter(Boolean);
    lines.push('', `**처리:** ${outcome.join(', ')}. ${item.ms}ms, 토큰 ${item.tokens.input}/${item.tokens.output}`);
    const text = item.answer ?? item.draft;
    if (text) lines.push('', item.answer ? '**답변:**' : '**보여주지 않은 초안:**', '', ...quote(text));
    if (item.answerSources.length) {
      lines.push('', '**근거:**', ...item.answerSources.map((s) => `- ${s.title}${s.url ? ` (${s.url})` : ''}`));
    }
    if (item.chunks.length) {
      lines.push('', '**찾은 조각:**', ...item.chunks.map((c) => `- ${c.title} (${c.score.toFixed(3)})`));
    }
    lines.push('', '**판정:** ');
  }
  return `${lines.join('\n')}\n`;
}

/** The results folder, made and tried out before anything is paid for. */
function resultsFolder(dir: string): string {
  const folder = join(dir, 'results');
  try {
    mkdirSync(folder, { recursive: true });
    const probe = join(folder, `.probe-${process.pid}`);
    writeFileSync(probe, '');
    rmSync(probe);
  } catch {
    throw new Failure('비공개 폴더의 results에 파일을 쓸 수 없습니다.');
  }
  return folder;
}

/** Never half a file, even when the run is killed while writing. */
function writeWhole(path: string, text: string): void {
  writeFileSync(`${path}.tmp`, text);
  renameSync(`${path}.tmp`, path);
}

async function evaluate(argv: string[], deps: EvalDeps): Promise<number> {
  const { out, ask, now } = deps;
  const { model, effort, threshold, examples, file } = options(argv);
  const dir = privateDir(deps.env);
  const { banned } = readBanned(dir);
  const questions = examples ? exampleQuestions() : readQuestions(dir, file);
  const apiKey = readAnthropicKey(dir);
  const secrets = readSecrets(dir);
  const results = resultsFolder(dir);

  // Read before the first question: a later reading could name newer documents
  // than the ones the answers were made from.
  const api = cloudflare({ ...secrets, fetch: deps.fetch, sleep: deps.sleep });
  const docs = (await readDocsVersion(await api.database())) ?? '';
  const settled = isSettled(docs);
  if (!settled) out('주의: 문서 올리기가 끝나지 않아, 이 결과로는 예시 답변을 저장할 수 없습니다.');

  const estimate = cost(model, { input: ESTIMATE.input * questions.length, output: ESTIMATE.output * questions.length });
  out(`질문 ${questions.length}개, 모델 ${model}, effort ${effort}, 예상 비용 약 $${estimate.toFixed(3)}`);
  const answer = await ask('진행할까요? (y/N) ');
  if (!isYes(answer)) {
    out(notConfirmed(answer));
    return 1;
  }

  const time = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Seoul' }).format(now());
  const name = `${time.replace(/[-:]/g, '').replace(' ', '-')}-${model}`;
  const settings = { model, effort, threshold, questions: examples ? 'ASK_EXAMPLES' : file, time };
  const version = settled ? await reuseVersion(docs, { model, effort, banned }) : '';
  const items: Item[] = [];

  /** Writes both files with the questions finished so far. */
  const save = (complete: boolean) => {
    const finished = items.filter(Boolean);
    const sum = totals(model, finished);
    const data = { complete, settings, docsVersion: docs, reuseVersion: version, totals: sum, items: finished };
    const header = [
      ...(complete ? [] : [`**끝나지 않은 평가입니다: 질문 ${questions.length}개 가운데 ${finished.length}개만 끝났습니다.**`, '']),
      `- 시각: ${time} (한국)`,
      `- 모델 ${model}, effort ${effort}, 기준 점수 ${threshold}`,
      `- 질문: ${settings.questions}`,
      `- 문서 버전: ${docs || '없음'}`,
      `- 재사용 버전: ${version || '없음'}`,
    ];
    writeWhole(join(results, `${name}.json`), `${JSON.stringify(data, null, 2)}\n`);
    writeWhole(join(results, `${name}.md`), markdown(header, sum, finished));
    return sum;
  };

  const token = randomBytes(32).toString('hex');
  out('평가용 Worker를 띄웁니다.');
  const server = await deps.start({
    secrets: { ANTHROPIC_API_KEY: apiKey, BANNED_WORDS: banned.join('\n'), EVAL_TOKEN: token },
    accountId: secrets.accountId,
  });
  try {
    out(`끝난 질문은 바로 results/${name}.json에 저장합니다.`);
    let done = 0;
    await inParallel([...questions.entries()], AT_ONCE, async ([i, question]) => {
      const body = { question: question.question, model, effort, threshold };
      const answered = await askOne(deps.fetch, server.url, token, body, banned);
      items[i] = { ...question, ...answered, mark: '' };
      // Only the position: an id or a question could hold anything.
      const failure = answered.failure ? ` (${answered.failure})` : '';
      out(`${++done}/${questions.length} 끝: ${i + 1}번 ${answered.status}${failure}`);
      // Saved at once: Ctrl+C or a crash must not lose what was paid for.
      try {
        save(false);
      } catch {
        out('중간 저장에 실패했습니다. 끝나면 다시 저장합니다.');
      }
    });
  } finally {
    try {
      server.stop();
    } catch {
      out('평가용 Worker를 닫지 못했습니다. 남은 프로세스가 있는지 확인해 주세요.');
    }
  }

  const sum = save(true);
  summary(sum).forEach(out);
  out(`저장했습니다: results/${name}.json, results/${name}.md`);
  if (items.some((item) => item.status === 'answered' || item.status === 'not_found')) return 0;
  out('답을 하나도 받지 못했습니다.');
  return 1;
}

/** Returns the exit code. */
export async function run(argv: string[], deps: EvalDeps): Promise<number> {
  return guard(deps.out, () => evaluate(argv, deps));
}

if (isMain(import.meta.url)) {
  process.exitCode = await run(process.argv.slice(2), { ...liveDeps(), start: startWranglerDev });
}
