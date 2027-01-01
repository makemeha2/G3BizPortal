import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkDocs, docHash, parseDoc, planUpload } from './documents.ts';
import { run } from './docs.ts';

// Everything here is fake: temporary folders and a fake Cloudflare. The real
// private folder is never read, because `run` only sees the `env` given to it.

const TOKEN = 'fake-token-value';
const ACCOUNT = 'fake-account-value';
const NOW = new Date('2027-01-01T16:00:00Z'); // already 2027-01-02 in Korea

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

interface Fields {
  title?: string;
  kind?: string;
  url?: string;
  body?: string;
}

const draft = ({ title = '가짜 문서', kind = 'faq', url, body = '홍길동의 가짜 본문입니다.' }: Fields = {}) =>
  ['---', `title: ${title}`, `kind: ${kind}`, ...(url ? [`url: ${url}`] : []), 'approved:', 'approved_hash:', '---', '', body, ''].join('\n');

const approved = (fields: Fields = {}) => {
  const text = draft(fields);
  const { doc } = parseDoc(text);
  return text
    .replace('approved:', 'approved: 2027-01-01')
    .replace('approved_hash:', `approved_hash: ${docHash(doc!)}`);
};

function folder(docs: Record<string, string>, banned: string | null = '가짜회사\n') {
  const dir = mkdtempSync(join(tmpdir(), 'ask-docs-'));
  folders.push(dir);
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, '.env'), `\uFEFFCLOUDFLARE_API_TOKEN=${TOKEN}\r\nCLOUDFLARE_ACCOUNT_ID=${ACCOUNT}\r\n`);
  if (banned !== null) writeFileSync(join(dir, 'banned.txt'), banned);
  for (const [name, text] of Object.entries(docs)) writeFileSync(join(dir, 'docs', name), text);
  return dir;
}

interface Item {
  id: string;
  key: string;
  status: string;
  metadata: Record<string, string>;
}

/** An in-memory stand-in for the parts of the Cloudflare API the command uses. */
class Cloud {
  items: Item[] = [];
  version: string | undefined;
  calls: string[] = [];
  pageSize = 50;
  fields = ['title', 'kind', 'url', 'hash'];
  databases = [{ uuid: 'db-id', name: 'ask-ggg' }];
  /** Status an uploaded item ends up with. */
  indexed = 'completed';
  /** Return a Response to replace the normal one, or throw to break the connection. */
  intercept?: (call: string) => Response | undefined;
  /** How many more lists still show a deleted item. */
  lag = 0;
  private deleted: { item: Item; lists: number }[] = [];
  private nextId = 1;

  add(key: string, text: string, status = 'completed') {
    const { doc } = parseDoc(text);
    this.items.push({ id: `old-${this.nextId++}`, key, status, metadata: { hash: docHash(doc!) } });
  }

  writes() {
    return this.calls.filter((c) => /^(DELETE|UPLOAD|VERSION)/.test(c));
  }

  fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    expect(url.pathname.startsWith(`/client/v4/accounts/${ACCOUNT}/`)).toBe(true);
    expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${TOKEN}`);
    const path = url.pathname.split(`/${ACCOUNT}`)[1]!;
    const instance = '/ai-search/namespaces/default/instances/ask-ggg';

    let call = `${method} ${path}`;
    let form: FormData | undefined;
    let sql: { sql: string; params?: string[] } | undefined;
    if (path === `${instance}/items` && method === 'POST') {
      form = init.body as FormData;
      call = `UPLOAD ${(form.get('file') as File).name}`;
    } else if (path.startsWith(`${instance}/items/`) && method === 'DELETE') {
      call = `DELETE ${this.items.find((i) => path.endsWith(`/${i.id}`))?.key ?? '?'}`;
    } else if (path.endsWith('/query')) {
      sql = JSON.parse(init.body as string);
      call = sql!.sql.startsWith('SELECT') ? 'READ' : `VERSION ${sql!.params![1]}`;
    } else if (path === `${instance}/items`) {
      call = 'LIST';
    }
    this.calls.push(call);

    const replaced = this.intercept?.(call);
    if (replaced) return replaced;

    const ok = (result: unknown, extra: object = {}) => Response.json({ success: true, result, ...extra });
    if (path === instance) return ok({ id: 'ask-ggg', custom_metadata: this.fields.map((field_name) => ({ field_name, data_type: 'text' })) });
    if (path === '/d1/database') return ok(this.databases);
    if (path === '/d1/database/db-id/query') {
      if (call === 'READ') return ok([{ success: true, results: this.version === undefined ? [] : [{ value: this.version }] }]);
      this.version = sql!.params![1];
      return ok([{ success: true, results: [] }]);
    }
    if (call === 'LIST') {
      const page = Number(url.searchParams.get('page'));
      const shown = [...this.items, ...this.deleted.filter((d) => d.lists > 0).map((d) => d.item)];
      const result = shown.slice((page - 1) * this.pageSize, page * this.pageSize);
      if (page * this.pageSize >= shown.length) for (const d of this.deleted) d.lists--;
      return ok(result, { result_info: { total_count: shown.length } });
    }
    if (form) {
      const file = form.get('file') as File;
      const item = { id: `new-${this.nextId++}`, key: file.name, status: this.indexed, metadata: JSON.parse(form.get('metadata') as string) };
      this.items.push(item);
      this.uploaded.set(file.name, await file.text());
      return ok(item);
    }
    if (method === 'DELETE') {
      for (const item of this.items.filter((i) => path.endsWith(`/${i.id}`))) {
        this.deleted.push({ item, lists: this.lag });
      }
      this.items = this.items.filter((i) => !path.endsWith(`/${i.id}`));
      return ok({});
    }
    throw new Error(`unexpected call: ${call}`);
  };

  uploaded = new Map<string, string>();
}

async function command(argv: string[], dir: string | undefined, cloud = new Cloud(), answer: string | null = 'y') {
  const lines: string[] = [];
  let time = NOW.getTime();
  let asked = 0;
  const code = await run(argv, {
    env: dir === undefined ? {} : { ASK_PRIVATE_DIR: dir },
    fetch: cloud.fetch,
    out: (line) => lines.push(line),
    ask: async () => (asked++, answer),
    now: () => new Date(time),
    sleep: async (ms) => void (time += ms),
  });
  return { code, out: lines.join('\n'), asked, cloud };
}

const names = ['a.md', 'b.md'];
const two = () => Object.fromEntries(names.map((name) => [name, approved({ title: name })]));

describe('checkDocs', () => {
  const check = (text: string, name = 'a.md', banned = ['가짜회사']) =>
    checkDocs([{ name, text }], banned).map((p) => p.reason).join('\n');

  it('accepts an approved document', () => {
    expect(checkDocs([{ name: 'a.md', text: approved({ url: 'https://blog.g3biz.kr/x' }) }], ['가짜회사'])).toEqual([]);
  });

  it.each([
    ['body', { body: '홍길동의 가짜 본문입니다!' }],
    ['title', { title: '바뀐 제목' }],
    ['url', { url: 'https://blog.g3biz.kr/y' }],
    ['kind', { kind: 'blog' }],
  ])('refuses a document whose %s changed after approval', (_, change) => {
    const base = { url: 'https://blog.g3biz.kr/x' };
    const hash = /approved_hash: (\w+)/.exec(approved(base))![1];
    const text = approved({ ...base, ...change }).replace(/approved_hash: \w+/, `approved_hash: ${hash}`);
    expect(check(text)).toContain('승인한 뒤에 바뀌었습니다');
  });

  it('hashes the same whatever the line endings and BOM', () => {
    const text = approved({ body: '첫 줄\n둘째 줄' });
    expect(check(`\uFEFF${text.replaceAll('\n', '\r\n')}`)).toBe('');
  });

  it('hashes title, kind, url and body without ambiguity', () => {
    const doc = { title: 'a', kind: 'faq', url: undefined, body: 'b' };
    expect(docHash(doc)).toBe(createHash('sha256').update('["a","faq","","b"]').digest('hex'));
  });

  it.each([
    ['not approved', draft(), '승인하지 않았습니다'],
    ['a blank hash', approved().replace(/approved_hash: \w+/, 'approved_hash:'), '승인하지 않았습니다'],
    ['an unknown kind', approved({ kind: 'secret' }), 'kind'],
    ['a disallowed url', approved({ url: 'https://example.com/x' }), 'url'],
    ['an empty title', approved({ title: '' }), 'title'],
    ['an empty body', approved({ body: '' }), '본문'],
    ['an unknown field', approved().replace('kind:', 'extra: 1\nkind:'), '머리말'],
    ['a duplicate field', approved().replace('kind:', 'title: x\nkind:'), '두 번'],
    ['a missing field', approved().replace('kind: faq\n', ''), 'kind'],
    ['fields out of order', approved().replace('title: 가짜 문서\nkind: faq', 'kind: faq\ntitle: 가짜 문서'), '순서'],
    ['no header', '본문만 있음', '머리말'],
  ])('refuses %s', (_, text, reason) => {
    expect(check(text)).toContain(reason);
  });

  it('allows comments after the values, as in the plan', () => {
    const text = approved().replace('kind: faq', 'kind: faq        # career | faq').replace(/(approved: \S+)/, '$1   # 메모');
    expect(check(text)).toBe('');
  });

  it.each([
    ['the body', approved({ body: '가짜 회사에서 일했다' })],
    ['the title', approved({ title: '가짜회사' })],
    ['the url', approved({ url: `https://blog.g3biz.kr/${encodeURIComponent('가짜회사')}` })],
    ['a header comment', approved().replace('kind: faq', 'kind: faq # 가짜회사')],
  ])('finds a banned word in %s without repeating it', (_, text) => {
    const reasons = check(text);
    expect(reasons).toContain('금지어');
    expect(reasons).not.toContain('가짜회사');
  });

  const percent = encodeURIComponent('가짜회사');
  const decimal = [...'가짜회사'].map((c) => `&#${c.codePointAt(0)};`).join('');
  const hex = [...'가짜회사'].map((c) => `&#x${c.codePointAt(0)!.toString(16)};`).join('');

  it.each([
    ['a link in the body', approved({ body: `[소개](https://example.com/${percent})` })],
    ['a link beside a stray %', approved({ body: `100% 확실: https://example.com/%zz/${percent}` })],
    ['a link after an invalid escape', approved({ body: `https://example.com/%FF${percent}` })],
    ['a url with a stray %', approved({ url: `https://blog.g3biz.kr/100%/${percent}` })],
    ['a header comment, encoded', approved().replace('kind: faq', `kind: faq # ${percent}`)],
    ['decimal entities', approved({ body: `${decimal}에서` })],
    ['hex entities', approved({ title: hex })],
    ['a file with no header, encoded', percent],
  ])('finds an encoded banned word in %s', (_, text) => {
    expect(check(text)).toContain('금지어');
  });

  it('leaves entities and escapes that stand for nothing', () => {
    expect(check(approved({ body: '&#99999999; &#xZZ; %E0%A4 100%' }))).toBe('');
  });

  it('hides a file name that holds an encoded banned word', () => {
    const name = `${percent}.md`;
    const problems = checkDocs([{ name, text: approved() }], ['가짜회사']);
    expect(problems).toHaveLength(1);
    expect(JSON.stringify(problems)).not.toContain(percent);
  });

  it.each(['가짜 문서 # 메모', '# 제목을 적으세요'])('refuses the title %j, which would publish a comment', (title) => {
    expect(check(approved({ title }))).toContain('주석');
  });

  it('allows a # that is part of a word in the title', () => {
    expect(check(approved({ title: 'C# 이야기' }))).toBe('');
  });

  it('hides a file name that holds a banned word', () => {
    const problems = checkDocs([{ name: '가짜회사.md', text: approved() }], ['가짜회사']);
    expect(problems).toHaveLength(1);
    expect(JSON.stringify(problems)).not.toContain('가짜회사');
  });

  it('refuses a file name too long to be an item key', () => {
    expect(check(approved(), `${'a'.repeat(126)}.md`)).toContain('128');
  });
});

describe('planUpload', () => {
  const remote = (key: string, hash: string, status = 'completed') => ({ id: key, key, status, hash });

  it('uploads new, changed and failed documents and removes the rest', () => {
    const local = ['same', 'new', 'changed', 'failed', 'skipped', 'outdated', 'running'].map((name) => ({ name, hash: '1' }));
    const plan = planUpload(local, [
      remote('same', '1'),
      remote('changed', '2'),
      remote('failed', '1', 'error'),
      remote('skipped', '1', 'skipped'),
      remote('outdated', '1', 'outdated'),
      remote('running', '1', 'running'),
      remote('gone', '1'),
    ]);
    expect(plan).toEqual({ upload: ['new', 'changed', 'failed', 'skipped', 'outdated'], remove: ['gone'] });
  });
});

describe('check', () => {
  it('passes on approved documents', async () => {
    expect((await command(['check'], folder(two()))).code).toBe(0);
  });

  it('lists every problem and fails, without calling Cloudflare', async () => {
    const { code, out, cloud } = await command(['check'], folder({ 'a.md': draft(), 'b.md': approved({ kind: 'x' }) }));
    expect(code).toBe(1);
    expect(out).toContain('a.md');
    expect(out).toContain('b.md');
    expect(cloud.calls).toEqual([]);
  });

  it('warns about very short banned entries by line number only', async () => {
    const { out } = await command(['check'], folder(two(), '가짜회사\n\nzq\n'));
    expect(out).toContain('3번째 줄');
    expect(out).not.toContain('zq');
  });

  it('needs ASK_PRIVATE_DIR', async () => {
    const { code, out } = await command(['check'], undefined);
    expect(code).toBe(1);
    expect(out).toContain('ASK_PRIVATE_DIR');
  });

  it.each(['check', 'approve', 'upload'])('%s fails without a usable banned list', async (name) => {
    for (const banned of [null, '\n  \n', Buffer.from('\uFEFF가짜회사', 'utf16le') as unknown as string]) {
      const dir = folder({ 'a.md': draft() }, banned);
      const { code, out, cloud } = await command(name === 'approve' ? [name, 'a.md'] : [name], dir);
      expect(code).toBe(1);
      expect(out).toContain('banned.txt');
      expect(cloud.calls).toEqual([]);
      expect(readFileSync(join(dir, 'docs', 'a.md'), 'utf8')).toBe(draft());
    }
  });
});

describe('approve', () => {
  const read = (dir: string, name: string) => readFileSync(join(dir, 'docs', name), 'utf8');

  it('writes the Korean date and the hash and changes nothing else', async () => {
    const before = `\uFEFF${draft().replace('approved:', 'approved:            # 승인 명령이 채움').replaceAll('\n', '\r\n')}`;
    const dir = folder({ 'a.md': before });
    const { code } = await command(['approve', 'a.md'], dir);
    expect(code).toBe(0);
    const hash = docHash(parseDoc(before).doc!);
    expect(read(dir, 'a.md')).toBe(
      before.replace('approved:            #', 'approved: 2027-01-02 #').replace('approved_hash:', `approved_hash: ${hash}`),
    );
    expect((await command(['check'], dir)).code).toBe(0);
  });

  it('accepts several files, by name or full path', async () => {
    const dir = folder({ 'a.md': draft(), 'b.md': draft() });
    expect((await command(['approve', 'a.md', join(dir, 'docs', 'b.md')], dir)).code).toBe(0);
    expect((await command(['check'], dir)).code).toBe(0);
  });

  it('works with a relative ASK_PRIVATE_DIR', async () => {
    const dir = folder({ 'a.md': draft() });
    expect((await command(['approve', 'a.md'], relative(process.cwd(), dir))).code).toBe(0);
    expect((await command(['check'], dir)).code).toBe(0);
  });

  it('changes no file when one of them has a problem', async () => {
    const dir = folder({ 'a.md': draft(), 'b.md': draft({ body: '가짜회사' }) });
    const { code, out } = await command(['approve', 'a.md', 'b.md'], dir);
    expect(code).toBe(1);
    expect(out).not.toContain('가짜회사');
    expect(read(dir, 'a.md')).toBe(draft());
  });

  it('refuses a file that is not in the docs folder', async () => {
    const dir = folder({ 'a.md': draft() });
    expect((await command(['approve', 'missing.md'], dir)).code).toBe(1);
    expect((await command(['approve', join(dir, 'a.md')], dir)).code).toBe(1);
    expect((await command(['approve'], dir)).code).toBe(1);
  });
});

describe('upload', () => {
  it('uploads the body and metadata, then changes the version before and after', async () => {
    const text = approved({ title: '제목', url: 'https://blog.g3biz.kr/x', body: '본문 줄' });
    const { code, cloud, asked } = await command(['upload'], folder({ 'a.md': text }));
    expect(code).toBe(0);
    expect(asked).toBe(1);
    expect(cloud.uploaded.get('a.md')).toBe('본문 줄');
    expect(cloud.items[0]!.metadata).toEqual({ title: '제목', kind: 'faq', url: 'https://blog.g3biz.kr/x', hash: docHash(parseDoc(text).doc!) });
    const [first, upload, second] = cloud.writes();
    expect([first, upload, second]).toEqual([expect.stringMatching(/^VERSION pending:/), 'UPLOAD a.md', `VERSION ${cloud.version}`]);
    expect(cloud.version).not.toContain('pending');
    expect(first).not.toContain(cloud.version);
    expect(cloud.calls.lastIndexOf('LIST')).toBeGreaterThan(cloud.calls.indexOf('UPLOAD a.md'));
    expect(cloud.calls.lastIndexOf('LIST')).toBeLessThan(cloud.calls.lastIndexOf(`VERSION ${cloud.version}`));
  });

  it('reads every page, deletes removed and changed items first and leaves the rest', async () => {
    const cloud = new Cloud();
    cloud.pageSize = 2;
    cloud.add('a.md', approved({ title: 'a.md' }));
    cloud.add('b.md', approved({ title: '옛 제목' }));
    cloud.add('gone.md', approved());
    const { code, out } = await command(['upload'], folder(two()), cloud);
    expect(code).toBe(0);
    expect(cloud.writes().slice(1, -1).sort()).toEqual(['DELETE b.md', 'DELETE gone.md', 'UPLOAD b.md']);
    expect(cloud.writes().at(-2)).toBe('UPLOAD b.md');
    expect(cloud.items.map((i) => i.key).sort()).toEqual(names);
    expect(out).toContain('gone.md');
  });

  it('uploads nothing until the deleted items have left the list', async () => {
    const cloud = new Cloud();
    cloud.add('a.md', approved({ title: '옛 제목' }));
    cloud.lag = 2;
    expect((await command(['upload'], folder(two()), cloud)).code).toBe(0);
    const after = cloud.calls.slice(cloud.calls.indexOf('DELETE a.md') + 1);
    expect(after.slice(0, after.findIndex((c) => c.startsWith('UPLOAD')))).toEqual(['LIST', 'LIST', 'LIST']);
  });

  it('keeps waiting when a list comes back short while indexing', async () => {
    const cloud = new Cloud();
    let lists = 0;
    // The first list is the one the plan is made from; the next one is short.
    cloud.intercept = (call) =>
      call === 'LIST' && ++lists === 2
        ? Response.json({ success: true, result: [], result_info: { total_count: 2 } })
        : undefined;
    expect((await command(['upload'], folder(two()), cloud)).code).toBe(0);
  });

  it('plans nothing from a short list', async () => {
    const cloud = new Cloud();
    cloud.intercept = (call) =>
      call === 'LIST' ? Response.json({ success: true, result: [], result_info: { total_count: 2 } }) : undefined;
    const { code, out } = await command(['upload'], folder(two()), cloud);
    expect(code).toBe(1);
    expect(out).toContain('끝까지 읽지 못했습니다');
    expect(cloud.writes()).toEqual([]);
  });

  it('does not touch the version when nothing changed', async () => {
    const cloud = new Cloud();
    cloud.version = 'v1';
    for (const [name, text] of Object.entries(two())) cloud.add(name, text);
    const { code, out, asked } = await command(['upload'], folder(two()), cloud);
    expect(code).toBe(0);
    expect(asked).toBe(0);
    expect(cloud.writes()).toEqual([]);
    expect(out).toContain('바뀐 문서가 없습니다');
  });

  it.each([
    ['an unapproved document', { 'a.md': approved(), 'b.md': draft() }],
    ['an empty folder', {}],
  ])('calls nothing for %s', async (_, docs) => {
    const { code, cloud } = await command(['upload'], folder(docs));
    expect(code).toBe(1);
    expect(cloud.calls).toEqual([]);
  });

  it.each(['n', '', 'yes please', null])('writes nothing when the answer is %j', async (answer) => {
    const { code, cloud } = await command(['upload'], folder(two()), new Cloud(), answer);
    expect(code).toBe(1);
    expect(cloud.writes()).toEqual([]);
  });

  it.each([
    ['the database is missing', (c: Cloud) => void (c.databases = [{ uuid: 'x', name: 'ask-ggg-old' }]), 'D1'],
    ['the instance is missing', (c: Cloud) => void (c.intercept = (call) => (call.endsWith('instances/ask-ggg') ? new Response('{}', { status: 404 }) : undefined)), 'AI Search'],
    ['the instance lacks the hash field', (c: Cloud) => void (c.fields = ['title', 'kind', 'url']), 'hash'],
  ])('stops before any change when %s', async (_, break_, word) => {
    const cloud = new Cloud();
    break_(cloud);
    const { code, out } = await command(['upload'], folder(two()), cloud);
    expect(code).toBe(1);
    expect(out).toContain(word);
    expect(cloud.writes()).toEqual([]);
  });

  it('fails when indexing fails, and the next run finishes the job', async () => {
    const dir = folder(two());
    const cloud = new Cloud();
    cloud.indexed = 'error';
    const failed = await command(['upload'], dir, cloud);
    expect(failed.code).toBe(1);
    expect(failed.out).toContain('다시 실행해도 안전합니다');
    expect(cloud.version).toMatch(/^pending:/);

    cloud.indexed = 'completed';
    expect((await command(['upload'], dir, cloud)).code).toBe(0);
    expect(cloud.version).not.toContain('pending');
    expect(cloud.items).toHaveLength(2);
  });

  it('gives up after the time limit', async () => {
    const cloud = new Cloud();
    cloud.indexed = 'running';
    const { code, out } = await command(['upload'], folder(two()), cloud);
    expect(code).toBe(1);
    expect(out).toContain('시간');
    expect(cloud.version).toMatch(/^pending:/);
  });

  it('finishes an upload that stopped just before the second version change', async () => {
    const cloud = new Cloud();
    cloud.version = 'pending:earlier';
    for (const [name, text] of Object.entries(two())) cloud.add(name, text);
    const { code, asked } = await command(['upload'], folder(two()), cloud);
    expect(code).toBe(0);
    expect(asked).toBe(1);
    expect(cloud.writes()).toEqual([`VERSION ${cloud.version}`]);
    expect(cloud.version).not.toContain('pending');
  });

  it('finishes an upload that stopped half way', async () => {
    const dir = folder(two());
    const cloud = new Cloud();
    cloud.intercept = (call) => (call === 'UPLOAD b.md' ? new Response('{}', { status: 400 }) : undefined);
    const stopped = await command(['upload'], dir, cloud);
    expect(stopped.code).toBe(1);
    expect(stopped.out).toContain('b.md 올리기: 실패했습니다 (HTTP 400)');
    expect(cloud.version).toMatch(/^pending:/);

    cloud.intercept = undefined;
    expect((await command(['upload'], dir, cloud)).code).toBe(0);
    expect(cloud.items.map((i) => i.key).sort()).toEqual(names);
    expect(cloud.version).not.toContain('pending');
  });

  it.each([
    ['a server error', () => new Response('oops', { status: 503 })],
    ['too many requests', () => new Response('{}', { status: 429 })],
    ['a broken connection', () => { throw new TypeError('fetch failed'); }],
  ])('retries %s a few times only', async (_, fail) => {
    const once = new Cloud();
    let failures = 1;
    once.intercept = (call) => (call === 'UPLOAD a.md' && failures-- > 0 ? fail() : undefined);
    expect((await command(['upload'], folder(two()), once)).code).toBe(0);

    const always = new Cloud();
    always.intercept = (call) => (call === 'UPLOAD a.md' ? fail() : undefined);
    expect((await command(['upload'], folder(two()), always)).code).toBe(1);
    expect(always.calls.filter((c) => c === 'UPLOAD a.md')).toHaveLength(4);
  });

  it('accepts "already exists" when a retried upload was stored the first time', async () => {
    const text = two()['a.md']!;
    const cloud = new Cloud();
    let tries = 0;
    cloud.intercept = (call) => {
      if (call !== 'UPLOAD a.md') return undefined;
      if (tries++) return Response.json({ success: false, errors: [{ code: 7042 }] }, { status: 409 });
      cloud.add('a.md', text); // stored, but the reply is lost
      throw new TypeError('fetch failed');
    };
    expect((await command(['upload'], folder(two()), cloud)).code).toBe(0);
    expect(tries).toBe(2);
    expect(cloud.version).not.toContain('pending');
  });

  it('does not accept "already exists" on the first try', async () => {
    const cloud = new Cloud();
    cloud.intercept = (call) => (call === 'UPLOAD a.md' ? new Response('{}', { status: 409 }) : undefined);
    const { code, out } = await command(['upload'], folder(two()), cloud);
    expect(code).toBe(1);
    expect(out).toContain('409');
    expect(cloud.calls.filter((c) => c === 'UPLOAD a.md')).toHaveLength(1);
  });

  it('sets the version when there is none, even with nothing to upload', async () => {
    const cloud = new Cloud();
    for (const [name, text] of Object.entries(two())) cloud.add(name, text);
    const { code, asked } = await command(['upload'], folder(two()), cloud);
    expect(code).toBe(0);
    expect(asked).toBe(1);
    expect(cloud.writes()).toEqual([`VERSION ${cloud.version}`]);
    expect(cloud.version).toBeTruthy();
  });

  it('does not retry other errors, and never prints the token or account id', async () => {
    const cloud = new Cloud();
    const body = { success: false, errors: [{ code: 7003, message: `bad ${TOKEN} for ${ACCOUNT}` }] };
    cloud.intercept = (call) => (call === 'LIST' ? Response.json(body, { status: 403 }) : undefined);
    const { code, out } = await command(['upload'], folder(two()), cloud);
    expect(code).toBe(1);
    expect(cloud.calls.filter((c) => c === 'LIST')).toHaveLength(1);
    expect(out).toContain('403');
    expect(out).toContain('7003');
    expect(out).not.toContain(TOKEN);
    expect(out).not.toContain(ACCOUNT);
  });

  it('never prints a banned word, even from a remote file name', async () => {
    const cloud = new Cloud();
    cloud.add('가짜회사.md', approved());
    const { code, out } = await command(['upload'], folder(two()), cloud);
    expect(code).toBe(0);
    expect(out).not.toContain('가짜회사');
  });
});
