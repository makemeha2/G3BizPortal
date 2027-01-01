// Saves the answers the operator has read as the example answers, and deletes
// saved answers.
//   npm run examples -- approve <result file> | delete <question>

import { readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { ASK_EXAMPLES, isAllowedLink, type AskSource } from '../../src/data/ask.ts';
import { isSettled } from '../src/store.ts';
import { hasBanned, questionKey, reuseVersion, sourceTexts } from '../src/text.ts';
import { guard, isMain, isYes, liveDeps, notConfirmed, type Deps } from './cli.ts';
import { cloudflare, readDocsVersion, type Database } from './cloudflare.ts';
import { Failure, privateDir, readBanned, readSecrets } from './private.ts';

const USAGE = '사용법: npm run examples -- approve <결과 파일> | delete <질문>';

interface Entry {
  question: string;
  answer: string;
  sources: AskSource[];
}

interface Results {
  model: string;
  effort: 'low' | 'medium';
  threshold: number;
  reuseVersion: string;
  items: Record<string, unknown>[];
}

async function database({ env, fetch, sleep }: Deps): Promise<Database> {
  return cloudflare({ ...readSecrets(privateDir(env)), fetch, sleep }).database();
}

/** A JSON result file of the eval command, and only one from the results folder. */
function readResults(dir: string, name: string): Results {
  const folder = join(dir, 'results');
  // A bare name, or a path from the private folder such as the one eval prints.
  const path = /[\\/]/.test(name) ? resolve(dir, name) : join(folder, name);
  const inside = relative(folder, path);
  if (!inside || inside.startsWith('..') || inside.includes(sep) || !inside.endsWith('.json')) {
    throw new Failure('비공개 폴더의 results에 있는 .json 결과 파일만 쓸 수 있습니다.');
  }
  let data: { settings?: { model?: unknown; effort?: unknown; threshold?: unknown }; reuseVersion?: unknown; items?: unknown };
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Failure('결과 파일을 읽지 못했습니다. 파일 이름을 확인해 주세요.');
  }
  const { model, effort, threshold } = data?.settings ?? {};
  const items = data?.items;
  if (
    typeof model !== 'string' ||
    (effort !== 'low' && effort !== 'medium') ||
    typeof threshold !== 'number' ||
    typeof data.reuseVersion !== 'string' ||
    !Array.isArray(items) ||
    !items.length ||
    !items.every((item) => item && typeof item === 'object')
  ) {
    throw new Failure('평가 명령이 만든 결과 파일이 아닙니다.');
  }
  return { model, effort, threshold, reuseVersion: data.reuseVersion, items };
}

const isSource = (value: unknown): value is AskSource => {
  const source = value as Partial<AskSource> | null;
  return typeof source?.title === 'string' && (source.url === undefined || typeof source.url === 'string');
};

/** The answer to save, or why it may not be saved. Nothing of it is repeated. */
function checkItem(item: Record<string, unknown>, banned: string[]): Entry | string {
  const { question, status, answer, answerSources } = item;
  if (typeof question !== 'string' || !ASK_EXAMPLES.includes(question)) return '예시 질문이 아닙니다.';
  if (status !== 'answered' || typeof answer !== 'string' || !answer.trim()) return '답변이 없습니다.';
  if (!Array.isArray(answerSources) || !answerSources.length || !answerSources.every(isSource)) {
    return '근거가 없습니다.';
  }
  if (!answerSources.every(({ url }) => url === undefined || isAllowedLink(url))) {
    return '근거에 링크로 쓸 수 없는 주소가 있습니다.';
  }
  if (hasBanned([answer, ...sourceTexts(answerSources)], banned)) return '금지어가 들어 있습니다.';
  return { question, answer, sources: answerSources.map(({ title, url }) => (url ? { title, url } : { title })) };
}

/** Fails unless answers made for `results` would be used now. */
async function checkVersion(db: Database, results: Results, banned: string[]): Promise<void> {
  const docs = await readDocsVersion(db);
  if (!isSettled(docs)) {
    throw new Failure('문서 올리기가 끝나지 않았습니다. npm run docs -- upload를 먼저 끝내 주세요.');
  }
  if ((await reuseVersion(docs, { ...results, banned })) !== results.reuseVersion) {
    throw new Failure('평가한 뒤에 문서, 지시문, 모델, 금지어 가운데 하나가 바뀌었습니다. 다시 평가해 주세요.');
  }
}

async function approve(deps: Deps, file: string): Promise<number> {
  const { out, ask, now } = deps;
  const dir = privateDir(deps.env);
  const { banned } = readBanned(dir);
  const results = readResults(dir, file);

  const checked = results.items.map((item) => checkItem(item, banned));
  const refused = checked.flatMap((entry, i) => (typeof entry === 'string' ? [`${i + 1}번째 항목: ${entry}`] : []));
  if (refused.length) {
    refused.forEach((line) => out(line));
    out('하나도 저장하지 않았습니다.');
    return 1;
  }
  const db = await database(deps);
  await checkVersion(db, results, banned);

  out(`모델 ${results.model}, effort ${results.effort}, 기준 점수 ${results.threshold}.`);
  out('Cloudflare의 ASK_MODEL, ASK_EFFORT, ASK_THRESHOLD가 이 값과 같은지 확인해 주세요.');
  const accepted: Entry[] = [];
  for (const entry of checked as Entry[]) {
    out('');
    out(`질문: ${entry.question}`);
    out(`답변: ${entry.answer}`);
    for (const { title, url } of entry.sources) out(`근거: ${title}${url ? ` (${url})` : ''}`);
    const answer = await ask('이 답변을 예시로 저장할까요? (y/N) ');
    if (answer === null) {
      out(notConfirmed(answer));
      return 1;
    }
    if (isYes(answer)) accepted.push(entry);
  }
  if (!accepted.length) {
    out('저장한 답변이 없습니다.');
    return 0;
  }

  // The documents may have changed while the operator was reading.
  await checkVersion(db, results, banned);
  // One statement, so that all are saved or none.
  await db.query(
    `INSERT INTO answers (key, version, question, answer, sources, kind, created_at)
     VALUES ${accepted.map(() => "(?, ?, ?, ?, ?, 'example', ?)").join(', ')}
     ON CONFLICT (key, version) DO UPDATE SET
       question = excluded.question, answer = excluded.answer, sources = excluded.sources,
       kind = 'example', created_at = excluded.created_at`,
    accepted.flatMap(({ question, answer, sources }) => [
      questionKey(question),
      results.reuseVersion,
      question,
      answer,
      JSON.stringify(sources),
      now().toISOString(),
    ]),
  );
  out(`예시 답변 ${accepted.length}개를 저장했습니다.`);
  return 0;
}

async function remove(deps: Deps, question: string): Promise<number> {
  const { out, ask } = deps;
  const key = questionKey(question);
  if (!key) throw new Failure(USAGE);
  const db = await database(deps);
  const [row] = await db.query<{ n: number }>('SELECT COUNT(*) AS n FROM answers WHERE key = ?', [key]);
  if (!row?.n) {
    out('이 질문에 저장된 답변이 없습니다.');
    return 0;
  }
  out(`저장된 답변 ${row.n}개가 있습니다.`);
  const answer = await ask('모두 지울까요? (y/N) ');
  if (!isYes(answer)) {
    out(notConfirmed(answer));
    return 1;
  }
  await db.query('DELETE FROM answers WHERE key = ?', [key]);
  out('지웠습니다. 질문 이력은 그대로 남습니다.');
  return 0;
}

/** Returns the exit code. */
export async function run(argv: string[], deps: Deps): Promise<number> {
  const [command, ...rest] = argv;
  return guard(deps.out, () => {
    // An unquoted question arrives in pieces.
    if (command === 'delete' && rest.length) return remove(deps, rest.join(' '));
    if (command === 'approve' && rest.length === 1) return approve(deps, rest[0]!);
    throw new Failure(USAGE);
  });
}

if (isMain(import.meta.url)) process.exitCode = await run(process.argv.slice(2), liveDeps());
