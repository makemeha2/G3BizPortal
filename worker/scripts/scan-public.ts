// Looks for banned words and key-shaped strings in everything this repository
// would publish: tracked files, new files that are not ignored, and the history
// of every ref. Only file names, commit ids and the kind of hit are printed.
//   npm run scan-public

import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { guard, isMain, liveDeps, type Deps } from './cli.ts';
import { hidesBanned } from './documents.ts';
import { Failure, privateDir, readBanned } from './private.ts';

/** The public, fixed starts of the keys looked for below. */
export const KEY_PREFIXES = {
  anthropic: 'sk-ant-',
  turnstile: '0x4AAAA',
  cloudflare: ['cfk_', 'cfut_', 'cfat_', 'cfast_'],
  privateKey: '-----BEGIN',
};

/** Key prefixes are checked by the key patterns, not as words. */
const PREFIX = new RegExp(`(?<![A-Za-z0-9])(?:${Object.values(KEY_PREFIXES).flat().join('|')})`, 'g');
const withoutPrefixes = (text: string): string => text.replace(PREFIX, ' ');

// Patterns precise enough that fake values and public site keys do not match.
// None of them matches its own source here.
const KEYS: [string, RegExp][] = [
  ['Anthropic', new RegExp(`${KEY_PREFIXES.anthropic}[a-z]{2,10}\\d{2}-[\\w-]{20,}`)],
  // Secret keys are 35 characters; the public site keys are 24.
  ['Turnstile 비밀', new RegExp(`(?<![\\w-])${KEY_PREFIXES.turnstile}[\\w-]{25,}`)],
  ['Cloudflare', new RegExp(`(?<![A-Za-z0-9])(?:${KEY_PREFIXES.cloudflare.join('|')})[A-Za-z0-9]{40}[0-9a-f]{8}`)],
  // Tokens from before the prefixes look like any 40 characters: only by name.
  ['Cloudflare', /(?:CLOUDFLARE|CF)_API_(?:TOKEN|KEY)["']?\s*[:=]\s*["']?[\w-]{37,}/],
  [
    '개인',
    new RegExp(
      `${KEY_PREFIXES.privateKey} [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----(?:\\s|\\\\[rn])+(?:[A-Za-z-]+:[^\\n]*\\n\\s*)*[A-Za-z0-9+/=]{40,}`,
    ),
  ],
];

/** The encoded part of a `data:` address: pictures and fonts match by accident. */
const DATA_PAYLOAD = /(data:[^,;"'`\s()]*(?:;[^,;"'`\s()]+)*;base64,)[A-Za-z0-9+/=_-]+/gi;

const keysIn = (text: string): string[] =>
  [...new Set(KEYS.filter(([, pattern]) => pattern.test(text)).map(([name]) => `키 모양 문자열: ${name} 키`))];

/** The texts to search in a file's content; none when it is binary. */
function decode(bytes: Buffer): string[] {
  // UTF-16 is full of zero bytes but is text.
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return [new TextDecoder('utf-16le').decode(bytes)];
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return [new TextDecoder('utf-16be').decode(bytes)];
  if (bytes.subarray(0, 8000).includes(0)) return [];
  try {
    return [new TextDecoder('utf-8', { fatal: true }).decode(bytes)];
  } catch {
    // Not UTF-8: perhaps saved in the old Korean encoding.
    return [bytes.toString('utf8'), new TextDecoder('euc-kr').decode(bytes)];
  }
}

function contentHits(bytes: Buffer, banned: string[]): string[] {
  const texts = decode(bytes).map((text) => text.replace(DATA_PAYLOAD, '$1 '));
  if (!texts.length) return [];
  const words = hidesBanned(texts.map(withoutPrefixes), banned);
  return [...(words ? ['금지어 (내용)'] : []), ...keysIn(texts.join('\n'))];
}

const textHits = (text: string, banned: string[], what: string): string[] => [
  ...(hidesBanned([withoutPrefixes(text)], banned) ? [`금지어 (${what})`] : []),
  ...keysIn(text),
];

function gitBytes(cwd: string, args: string[], input?: string): Buffer {
  const result = spawnSync('git', ['--no-replace-objects', ...args], { cwd, input, maxBuffer: 1024 ** 3 });
  if (result.status !== 0) throw new Failure('git 명령이 실패했습니다. 저장소 폴더에서 실행해 주세요.');
  return result.stdout;
}

const gitList = (cwd: string, args: string[]): string[] =>
  gitBytes(cwd, args).toString('utf8').split('\0').filter(Boolean);

/** The content of many objects with one git process. */
function readObjects(root: string, ids: string[]): Buffer[] {
  if (!ids.length) return [];
  const out = gitBytes(root, ['cat-file', '--batch'], ids.map((id) => `${id}\n`).join(''));
  let at = 0;
  return ids.map(() => {
    const end = out.indexOf(10, at);
    const size = Number(out.toString('utf8', at, end).split(' ')[2]);
    if (!Number.isInteger(size)) throw new Failure('git 기록의 일부를 읽지 못했습니다.');
    const body = out.subarray(end + 1, end + 1 + size);
    at = end + size + 2;
    return body;
  });
}

interface Found {
  /** Where: a commit id, or a word for what is not in a commit. */
  where: string;
  name: string | undefined;
  kind: string;
}

interface Blob {
  where: string;
  name: string;
}

/** A file in a commit or the index: submodules are not files here. */
const isFile = (mode: string, id: string): boolean => mode !== '160000' && !/^0+$/.test(id);

function scan(root: string, banned: string[]) {
  const found: Found[] = [];
  const names = new Map<string, string>();
  /** Every blob once, with the oldest place it was seen. */
  const blobs = new Map<string, Blob>();
  const addName = (name: string, where: string) => names.has(name) || names.set(name, where);
  const addBlob = (id: string, where: string, name: string) => blobs.has(id) || blobs.set(id, { where, name });

  // History, oldest first. Each changed file is ":modes ids status" then its path.
  const log = gitList(root, [
    '-c', 'log.showSignature=false', 'log', '--all', '--reverse', '--raw', '-z', '--no-abbrev', '--no-renames',
    '-m', '--root', '--format=%x01%H',
  ]);
  const commits = new Set<string>();
  let commit = '';
  for (let i = 0; i < log.length; i++) {
    const token = log[i]!.replace(/^\n/, '');
    if (token.startsWith('\x01')) {
      commit = token.slice(1).trim();
      commits.add(commit);
    } else if (token.startsWith(':')) {
      const [, mode, , id] = token.split(' ');
      const name = log[++i]!;
      addName(name, commit.slice(0, 10));
      if (isFile(mode!, id!)) addBlob(id!, commit.slice(0, 10), name);
    }
  }

  // Author, committer and message are all in the commit object.
  const ids = [...commits];
  readObjects(root, ids).forEach((bytes, i) => {
    for (const kind of textHits(bytes.toString('utf8'), banned, '커밋 정보')) {
      found.push({ where: ids[i]!.slice(0, 10), name: undefined, kind });
    }
  });

  // Ref names, and what a ref holds that is not a commit: tags above all.
  const refs = gitBytes(root, ['for-each-ref', '--format=%(objecttype) %(objectname) %(refname)'])
    .toString('utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split(' ') as [string, string, string]);
  for (const kind of textHits(refs.map(([, , ref]) => ref).join('\n'), banned, '브랜치·태그 이름')) {
    found.push({ where: 'ref', name: undefined, kind });
  }
  const tags = refs.filter(([type]) => type === 'tag').map(([, id]) => id);
  readObjects(root, tags).forEach((bytes, i) => {
    for (const kind of textHits(bytes.toString('utf8'), banned, '태그 내용')) {
      found.push({ where: tags[i]!.slice(0, 10), name: undefined, kind });
    }
  });
  for (const [type, id] of refs) if (type === 'blob') addBlob(id, id.slice(0, 10), '(ref)');

  // The index, which may differ from both the history and the disk.
  for (const entry of gitList(root, ['ls-files', '-z', '--stage'])) {
    const tab = entry.indexOf('\t');
    const [mode, id] = entry.slice(0, tab).split(' ');
    const name = entry.slice(tab + 1);
    addName(name, '추가 대기');
    if (isFile(mode!, id!)) addBlob(id!, '추가 대기', name);
  }
  const entries = [...blobs];
  readObjects(root, entries.map(([id]) => id)).forEach((bytes, i) => {
    const { where, name } = entries[i]![1];
    for (const kind of contentHits(bytes, banned)) found.push({ where, name, kind });
  });

  // The files as they are on disk now.
  const files = gitList(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  for (const name of new Set(files)) {
    let bytes: Buffer;
    try {
      const path = join(root, name);
      const stat = lstatSync(path);
      if (stat.isDirectory()) continue;
      bytes = stat.isSymbolicLink() ? Buffer.from(readlinkSync(path)) : readFileSync(path);
    } catch (error) {
      // Tracked but deleted: the index and the history have it.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw new Failure('저장소의 파일 가운데 읽지 못한 것이 있습니다.');
    }
    addName(name, '현재 파일');
    for (const kind of contentHits(bytes, banned)) found.push({ where: '현재 파일', name, kind });
  }

  for (const [name, where] of names) {
    for (const kind of textHits(name, banned, '파일 이름')) found.push({ where, name, kind });
  }
  return { found, names: [...names.keys()], commits: commits.size, files: files.length };
}

/** Returns the exit code: 1 when anything was found. */
export async function run(argv: string[], { env, out, cwd }: Pick<Deps, 'env' | 'out'> & { cwd: string }): Promise<number> {
  return guard(out, () => {
    if (argv.length) throw new Failure('사용법: npm run scan-public');
    const { banned } = readBanned(privateDir(env));
    const root = gitBytes(cwd, ['rev-parse', '--show-toplevel']).toString('utf8').replace(/\r?\n$/, '');
    if (gitBytes(root, ['rev-parse', '--is-shallow-repository']).toString('utf8').trim() !== 'false') {
      throw new Failure('기록의 일부만 받은 저장소입니다. 전체 기록이 있는 곳에서 실행해 주세요.');
    }
    const { found, names, commits, files } = scan(root, banned);
    /** A name that itself holds a hit is replaced by its number. */
    const label = (name: string) =>
      textHits(name, banned, '').length ? `(이름에 금지어나 키가 있는 ${names.indexOf(name) + 1}번째 파일)` : name;
    const lines = new Set(
      found.map(({ where, name, kind }) => `${where}${name === undefined ? '' : ` ${label(name)}`}: ${kind}`),
    );
    lines.forEach((line) => out(line));
    const checked = `파일 ${files}개, 커밋 ${commits}개`;
    if (!lines.size) {
      out(`${checked}를 확인했습니다. 걸린 것이 없습니다.`);
      return 0;
    }
    out(`${checked}를 확인했습니다. ${lines.size}건이 걸렸습니다.`);
    return 1;
  });
}

if (isMain(import.meta.url)) {
  const { env, out } = liveDeps();
  process.exitCode = await run(process.argv.slice(2), { env, out, cwd: process.cwd() });
}
