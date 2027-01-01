// Operator commands for the documents the ask Worker answers from.
//   npm run docs -- check | approve <file...> | upload

import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DOCS_VERSION, isSettled, PENDING } from '../src/store.ts';
import { guard, inParallel, isMain, isYes, liveDeps, notConfirmed, type Deps } from './cli.ts';
import { cloudflare, IncompleteList, readDocsVersion, type Cloudflare } from './cloudflare.ts';
import { approveText, checkDocs, docHash, fileLabel, parseDoc, planUpload, type Problem } from './documents.ts';
import { docsDir, Failure, privateDir, readBanned, readDocs, readSecrets, type DocFile } from './private.ts';

const USAGE = '사용법: npm run docs -- check | approve <파일...> | upload';
const AT_ONCE = 3;
const POLL_EVERY = 10_000;
const TIME_LIMIT = 15 * 60_000;

interface Context extends Deps {
  dir: string;
  banned: string[];
}

function report(out: Deps['out'], problems: Problem[]): number {
  for (const { file, reason } of problems) out(`${file}: ${reason}`);
  out(`문제 ${problems.length}건. 아무것도 바꾸지 않았습니다.`);
  return 1;
}

function check({ dir, banned, out }: Context): number {
  const files = readDocs(dir);
  if (!files.length) throw new Failure('docs 폴더에 문서(.md)가 없습니다.');
  const problems = checkDocs(files, banned);
  if (problems.length) return report(out, problems);
  out(`문서 ${files.length}개, 문제가 없습니다.`);
  return 0;
}

function approve({ dir, banned, out, now }: Context, wanted: string[]): number {
  if (!wanted.length) throw new Failure(USAGE);
  const docs = readDocs(dir);
  const files = wanted.map((arg) => {
    // A bare name, or a path that points into the docs folder.
    const path = /[\\/]/.test(arg) ? resolve(arg) : join(docsDir(dir), arg);
    const file = docs.find((doc) => resolve(docsDir(dir), doc.name) === path);
    if (!file) throw new Failure('docs 폴더의 .md 파일만 승인할 수 있습니다. 파일 이름을 확인해 주세요.');
    return file;
  });
  const problems = checkDocs(files, banned, { approval: false });
  if (problems.length) return report(out, problems);

  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(now());
  for (const file of files) {
    writeFileSync(join(docsDir(dir), file.name), approveText(file.text!, date));
    out(`승인했습니다: ${file.name}`);
  }
  return 0;
}

/** Polls the list until `done`, within the time limit. A short list just means not yet. */
async function waitFor(
  { now, sleep }: Context,
  api: Cloudflare,
  done: (items: Awaited<ReturnType<Cloudflare['listItems']>>) => boolean,
  what: string,
): Promise<void> {
  const deadline = now().getTime() + TIME_LIMIT;
  for (;;) {
    const items = await api.listItems().catch((error) => {
      if (error instanceof IncompleteList) return null;
      throw error;
    });
    if (items && done(items)) return;
    if (now().getTime() >= deadline) throw new Failure(`${what} 시간이 너무 오래 걸려 멈췄습니다.`);
    await sleep(POLL_EVERY);
  }
}

async function upload(context: Context): Promise<number> {
  const { dir, banned, out, ask } = context;
  const files: DocFile[] = readDocs(dir);
  // An empty folder would delete everything that was uploaded.
  if (!files.length) throw new Failure('docs 폴더에 문서(.md)가 없어 올리지 않습니다.');
  const problems = checkDocs(files, banned);
  if (problems.length) return report(out, problems);
  // Uploaded from memory: a file edited from here on does not slip through unchecked.
  const docs = files.map((file) => {
    const doc = parseDoc(file.text!).doc!;
    return { ...doc, name: file.name, hash: docHash(doc) };
  });

  const api = cloudflare({ ...readSecrets(dir), fetch: context.fetch, sleep: context.sleep });
  await api.checkInstance();
  const db = await api.database();
  const version = await readDocsVersion(db);
  // No version yet counts as unfinished, so that this run writes one.
  const unfinished = !isSettled(version);
  const remote = await api.listItems();

  const plan = planUpload(docs, remote);
  if (!plan.upload.length && !plan.remove.length && !unfinished) {
    out('바뀐 문서가 없습니다.');
    return 0;
  }
  const known = new Set(remote.map((item) => item.key));
  const label = (name: string, i: number) => fileLabel(name, i + 1, banned);
  const show = (title: string, names: string[]) => {
    out(`${title} ${names.length}개`);
    names.map(label).forEach((name) => out(`  ${name}`));
  };
  show('새로 올림', plan.upload.filter((name) => !known.has(name)));
  show('바꿔 올림', plan.upload.filter((name) => known.has(name)));
  show('지움', plan.remove);
  if (version === undefined) out('문서 버전이 아직 없어 이번에 적습니다.');
  else if (unfinished) out('지난번 올리기가 끝나지 않았습니다. 이번에 마저 끝냅니다.');
  const answer = await ask('진행할까요? (y/N) ');
  if (!isYes(answer)) {
    out(notConfirmed(answer));
    return 1;
  }

  const setVersion = (value: string) =>
    db.query(
      'INSERT INTO meta (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value',
      [DOCS_VERSION, value],
    );
  try {
    // With nothing left to change, the marker from last time is enough.
    if (plan.upload.length || plan.remove.length) await setVersion(`${PENDING}${randomUUID()}`);

    const replaced = new Set([...plan.upload, ...plan.remove]);
    const old = remote.filter((item) => replaced.has(item.key));
    await inParallel(old, AT_ONCE, (item) => api.deleteItem(item.id));
    // The same name cannot be uploaded while the old item is still there.
    const gone = new Set(old.map((item) => item.id));
    if (gone.size) await waitFor(context, api, (items) => !items.some((item) => gone.has(item.id)), '지우기');

    await inParallel(
      docs.filter((doc) => plan.upload.includes(doc.name)),
      AT_ONCE,
      ({ name, title, kind, url, body, hash }) =>
        api.uploadItem(name, body, { title, kind, ...(url ? { url } : {}), hash }),
    );

    // Exactly the local documents, each one indexed.
    const wanted = new Map(docs.map((doc) => [doc.name, doc.hash]));
    const matches = (items: typeof remote) =>
      items.length === wanted.size &&
      new Set(items.map((item) => item.key)).size === wanted.size &&
      items.every((item) => item.status === 'completed' && wanted.get(item.key) === item.hash);
    await waitFor(
      context,
      api,
      (items) => {
        // Nothing left in progress and something failed: waiting will not help.
        const busy = items.some((item) => item.status === 'queued' || item.status === 'running');
        const failed = items.filter((item) => item.status === 'error' || item.status === 'skipped');
        if (!busy && failed.length) {
          throw new Failure(`색인에 실패했습니다: ${failed.map((item, i) => label(item.key, i)).join(', ')}`);
        }
        return matches(items);
      },
      '색인',
    );
    if (!matches(await api.listItems())) throw new Failure('올린 뒤의 목록이 docs 폴더와 다릅니다.');

    await setVersion(randomUUID());
  } catch (error) {
    out(error instanceof Failure ? error.message : '올리는 중에 오류가 났습니다.');
    out('올리기가 끝나지 않았습니다. 다시 실행해도 안전합니다: npm run docs -- upload');
    return 1;
  }
  out(`끝났습니다. 문서 ${docs.length}개. 검색에 모두 반영되기까지 몇 분 걸릴 수 있습니다.`);
  return 0;
}

/** Returns the exit code. */
export async function run(argv: string[], deps: Deps): Promise<number> {
  const [command, ...rest] = argv;
  return guard(deps.out, async () => {
    if (command !== 'check' && command !== 'approve' && command !== 'upload') throw new Failure(USAGE);
    const dir = privateDir(deps.env);
    const { banned, shortLines } = readBanned(dir);
    for (const line of shortLines) {
      deps.out(`주의: banned.txt ${line}번째 줄은 영문·숫자 2자 이하라서 엉뚱한 곳에 걸릴 수 있습니다.`);
    }
    const context = { ...deps, dir, banned };
    if (command === 'check') return check(context);
    if (command === 'approve') return approve(context, rest);
    return upload(context);
  });
}

if (isMain(import.meta.url)) process.exitCode = await run(process.argv.slice(2), liveDeps());
