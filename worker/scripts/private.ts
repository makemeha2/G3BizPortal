// The operator's private folder, outside the repository, named by ASK_PRIVATE_DIR.
// Messages here name files only, never the folder's path.

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { normalize, parseBanned } from '../src/text.ts';

/** A problem to show the operator as it is: nothing private goes into the message. */
export class Failure extends Error {}

export interface DocFile {
  name: string;
  /** Undefined when the file is not valid UTF-8. */
  text: string | undefined;
}

export function privateDir(env: Record<string, string | undefined>): string {
  const dir = env.ASK_PRIVATE_DIR?.trim();
  if (!dir) throw new Failure('환경변수 ASK_PRIVATE_DIR에 비공개 폴더를 지정해 주세요.');
  return resolve(dir);
}

/** Strict, so that a file saved in another encoding is not read as nonsense. The BOM is kept. */
function decode(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

function readText(path: string, label: string): string {
  let bytes: Uint8Array;
  try {
    bytes = readFileSync(path);
  } catch {
    throw new Failure(`비공개 폴더의 ${label} 파일을 읽지 못했습니다.`);
  }
  const text = decode(bytes);
  if (text === undefined) throw new Failure(`${label} 파일을 UTF-8로 저장해 주세요.`);
  return text.replace(/^\uFEFF/, '');
}

/** Never "nothing banned": a missing or empty list is a failure. */
export function readBanned(dir: string): { banned: string[]; shortLines: number[] } {
  const raw = readText(join(dir, 'banned.txt'), 'banned.txt');
  const banned = parseBanned(raw);
  if (!banned.length) throw new Failure('banned.txt에 금지어가 없습니다. 한 줄에 하나씩 적어 주세요.');
  // One or two Latin letters or digits are likely to match by accident.
  const shortLines = raw.split('\n').flatMap((line, i) => (/^[a-z0-9]{1,2}$/.test(normalize(line)) ? [i + 1] : []));
  return { banned, shortLines };
}

const readEnvFile = (dir: string) => parseEnv(readText(join(dir, '.env'), '.env'));

export function readAnthropicKey(dir: string): string {
  const key = readEnvFile(dir).ANTHROPIC_API_KEY?.trim();
  if (!key) throw new Failure('.env에 ANTHROPIC_API_KEY를 넣어 주세요.');
  return key;
}

export function readSecrets(dir: string): { token: string; accountId: string } {
  const values = readEnvFile(dir);
  const token = values.CLOUDFLARE_API_TOKEN?.trim();
  const accountId = values.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!token || !accountId) throw new Failure('.env에 CLOUDFLARE_API_TOKEN과 CLOUDFLARE_ACCOUNT_ID를 넣어 주세요.');
  return { token, accountId };
}

export const docsDir = (dir: string): string => join(dir, 'docs');

/** Every Markdown file in docs/, sorted by name. */
export function readDocs(dir: string): DocFile[] {
  let names: string[];
  try {
    names = readdirSync(docsDir(dir), { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.md$/i.test(entry.name) && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();
  } catch {
    throw new Failure('비공개 폴더의 docs 폴더를 읽지 못했습니다.');
  }
  return names.map((name) => ({ name, text: decode(readFileSync(join(docsDir(dir), name))) }));
}
