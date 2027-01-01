// The rules for the documents: header, approval, checks and what to upload.
// Pure functions: nothing here reads files or calls Cloudflare.

import { createHash } from 'node:crypto';
import { isAllowedLink } from '../../src/data/ask.ts';
import { decodePercent, hasBanned } from '../src/text.ts';
import type { DocFile } from './private.ts';

const KINDS = ['career', 'service', 'decision', 'blog', 'summary', 'faq'];
/** Header fields in the order they are written. Only `url` may be left out. */
const FIELDS = ['title', 'kind', 'url', 'approved', 'approved_hash'];
/** AI Search item keys are file names of at most this many characters. */
const MAX_NAME = 128;

/** What the hash covers, and what is uploaded. */
export interface Content {
  title: string;
  kind: string;
  url: string | undefined;
  body: string;
}

export interface Doc extends Content {
  approved: string;
  approvedHash: string;
}

export interface Problem {
  file: string;
  reason: string;
}

/** A value may be followed by a `# comment`, except the title, which is taken as written. */
const COMMENT = /(^|\s)#.*$/;

export function parseDoc(text: string): { doc?: Doc; problems: string[]; headerLines: string[] } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  const end = lines[0]?.trim() === '---' ? lines.findIndex((line, i) => i > 0 && line.trim() === '---') : -1;
  if (end < 0) return { problems: ['머리말(--- 두 줄 사이)이 없습니다.'], headerLines: [] };

  const problems: string[] = [];
  const headerLines = lines.slice(1, end);
  const values = new Map<string, string>();
  let last = -1;
  headerLines.forEach((line, i) => {
    if (!line.trim()) return;
    const match = /^([a-z_]+)\s*:(.*)$/.exec(line);
    const order = FIELDS.indexOf(match?.[1] ?? '');
    // The line is not repeated: it could hold anything.
    if (!match || order < 0) return void problems.push(`머리말 ${i + 2}번째 줄을 알 수 없습니다.`);
    const name = FIELDS[order]!;
    if (values.has(name)) return void problems.push(`머리말에 ${name} 항목이 두 번 있습니다.`);
    if (order < last) problems.push(`머리말 항목의 순서는 ${FIELDS.join(', ')}입니다.`);
    last = order;
    values.set(name, (name === 'title' ? match[2]! : match[2]!.replace(COMMENT, '')).trim());
  });
  for (const name of FIELDS) {
    if (name !== 'url' && !values.has(name)) problems.push(`머리말에 ${name} 항목이 없습니다.`);
  }

  const doc: Doc = {
    title: values.get('title') ?? '',
    kind: values.get('kind') ?? '',
    url: values.get('url') || undefined,
    approved: values.get('approved') ?? '',
    approvedHash: values.get('approved_hash') ?? '',
    body: lines.slice(end + 1).join('\n').trim(),
  };
  return { doc, problems, headerLines };
}

export function docHash({ title, kind, url, body }: Content): string {
  return createHash('sha256').update(JSON.stringify([title, kind, url ?? '', body])).digest('hex');
}

const decodeEntities = (text: string): string =>
  text.replace(/&#(?:x([0-9a-f]+)|(\d+));?/gi, (entity, hex?: string, decimal?: string) => {
    const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });

/** As written, and as a reader would see it once escapes and entities are decoded. */
export function hidesBanned(texts: string[], banned: string[]): boolean {
  const seen = texts.map((text) => decodeEntities(decodePercent(decodeEntities(text))));
  return hasBanned([...texts, ...seen], banned);
}

/** The file name, or its place in the list when the name itself holds a banned word. */
export function fileLabel(name: string, position: number, banned: string[]): string {
  return hidesBanned([name], banned) ? `(이름에 금지어가 있는 ${position}번째 파일)` : name;
}

/** Everything wrong with one file apart from its approval. */
function contentProblems(file: DocFile, banned: string[]): string[] {
  if (file.text === undefined) return ['UTF-8로 저장해 주세요.'];
  const { doc, problems, headerLines } = parseDoc(file.text);
  if (file.name.length > MAX_NAME) problems.push(`파일 이름이 ${MAX_NAME}자를 넘습니다.`);

  const texts = doc ? [file.name, ...headerLines, doc.body] : [file.name, file.text];
  if (hidesBanned(texts, banned)) problems.push('금지어가 들어 있습니다.');
  if (!doc) return problems;

  if (!doc.title) problems.push('title이 비어 있습니다.');
  // The title is taken as written, so a comment after it would be published.
  if (COMMENT.test(doc.title)) problems.push("title 뒤에는 주석을 달 수 없습니다. ' #' 부분을 지워 주세요.");
  if (!KINDS.includes(doc.kind)) problems.push(`kind는 ${KINDS.join(', ')} 가운데 하나여야 합니다.`);
  if (doc.url && !isAllowedLink(doc.url)) problems.push('url이 링크로 쓸 수 있는 주소가 아닙니다.');
  if (!doc.body) problems.push('본문이 비어 있습니다.');
  return problems;
}

function approvalProblems(file: DocFile): string[] {
  const doc = file.text === undefined ? undefined : parseDoc(file.text).doc;
  if (!doc) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(doc.approved) || !doc.approvedHash) return ['승인하지 않았습니다.'];
  return doc.approvedHash === docHash(doc) ? [] : ['승인한 뒤에 바뀌었습니다. 다시 승인해 주세요.'];
}

/** `approval: false` is for approving: everything else must already be right. */
export function checkDocs(files: DocFile[], banned: string[], { approval = true } = {}): Problem[] {
  return files.flatMap((file, i) => {
    const reasons = [...contentProblems(file, banned), ...(approval ? approvalProblems(file) : [])];
    return reasons.map((reason) => ({ file: fileLabel(file.name, i + 1, banned), reason }));
  });
}

/**
 * The same file with `approved` and `approved_hash` filled in. Line endings, the
 * BOM and comments stay. The file must have passed `checkDocs` without approval.
 */
export function approveText(text: string, date: string): string {
  const values: Record<string, string> = { approved: date, approved_hash: docHash(parseDoc(text).doc!) };
  // Odd entries are the line endings, so joining puts the file back together.
  const parts = text.split(/(\r\n|\r|\n)/);
  for (let i = 2; i < parts.length && parts[i]!.trim() !== '---'; i += 2) {
    const match = /^(approved|approved_hash)\s*:(.*)$/.exec(parts[i]!);
    if (!match) continue;
    const comment = COMMENT.exec(match[2]!)?.[0].trim();
    parts[i] = `${match[1]}: ${values[match[1]!]}${comment ? ` ${comment}` : ''}`;
  }
  return parts.join('');
}

export interface RemoteItem {
  id: string;
  key: string;
  status: string;
  /** The hash stored with the item when it was uploaded. */
  hash: string | undefined;
}

/** An item in one of these states has to be uploaded again. */
const FAILED = ['error', 'skipped', 'outdated'];

/** `upload`: new and changed documents. `remove`: items with no document any more. */
export function planUpload(
  local: { name: string; hash: string }[],
  remote: RemoteItem[],
): { upload: string[]; remove: string[] } {
  const upload = local.filter(({ name, hash }) => {
    const items = remote.filter((item) => item.key === name);
    return items.length !== 1 || items[0]!.hash !== hash || FAILED.includes(items[0]!.status);
  });
  const names = new Set(local.map((doc) => doc.name));
  const remove = new Set(remote.map((item) => item.key).filter((key) => !names.has(key)));
  return { upload: upload.map((doc) => doc.name), remove: [...remove] };
}
