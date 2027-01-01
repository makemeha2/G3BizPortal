import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { KEY_PREFIXES, run } from './scan-public.ts';

// Temporary repositories with fake words. The fake keys are put together at run
// time, so that this file itself holds nothing that looks like one.

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'ask-scan-'));
  folders.push(dir);
  return dir;
};

function git(repo: string, ...args: string[]): string {
  const config = ['user.name=tester', 'user.email=tester@example.com', 'core.autocrlf=false', 'commit.gpgsign=false', 'tag.gpgsign=false'];
  return execFileSync('git', [...config.flatMap((c) => ['-c', c]), ...args], { cwd: repo, encoding: 'utf8' }).trim();
}

const put = (repo: string, name: string, content: string | Buffer) => {
  mkdirSync(dirname(join(repo, name)), { recursive: true });
  writeFileSync(join(repo, name), content);
};

const commit = (repo: string, message = 'change') => {
  git(repo, 'add', '-A');
  git(repo, 'commit', '--allow-empty', '-q', '-m', message);
  return git(repo, 'rev-parse', 'HEAD');
};

function repository(files: Record<string, string | Buffer> = { 'README.md': '가짜 저장소입니다.\n' }) {
  const repo = temp();
  git(repo, 'init', '-q', '-b', 'main');
  for (const [name, content] of Object.entries(files)) put(repo, name, content);
  commit(repo);
  return repo;
}

const BANNED = '가짜회사\nACME\nZorblatCorp\n';

async function scan(repo: string, { banned = BANNED, cwd = repo } = {}) {
  const dir = temp();
  writeFileSync(join(dir, 'banned.txt'), banned);
  const lines: string[] = [];
  const code = await run([], { env: { ASK_PRIVATE_DIR: dir }, out: (line) => lines.push(line), cwd });
  const text = lines.join('\n');
  // Whatever was found, the words themselves are never printed.
  expect(text).not.toMatch(/가짜\s?회사|ACME|Zorblat|sk-ant-api|-----BEGIN/i);
  expect(text).not.toContain(dir);
  return { code, text };
}

const anthropicKey = () => `${KEY_PREFIXES.anthropic}api03-${'a1B2'.repeat(24)}`;

// Each case starts git many times, which is slow on Windows.
describe('scan-public', { timeout: 30_000 }, () => {
  it('passes a clean repository', async () => {
    const { code, text } = await scan(repository());
    expect(code).toBe(0);
    expect(text).toContain('없습니다');
  });

  it('finds a banned word in the history of a deleted file', async () => {
    const repo = repository();
    put(repo, 'notes.txt', '가짜 회사에서 만든 것\n');
    const added = commit(repo);
    rmSync(join(repo, 'notes.txt'));
    commit(repo, 'remove');
    const { code, text } = await scan(repo);
    expect(code).toBe(1);
    expect(text).toContain('notes.txt');
    expect(text).toContain(added.slice(0, 10));
  });

  it('skips the payload of a data: address, but reads what follows it', async () => {
    const payload = `ab+ACME/cd+ZorblatCorp${'A'.repeat(40)}==`;
    const repo = repository({
      'a.css': `a { src: url(data:font/woff2;base64,${payload}) }\n`,
      'b.css': 'url(data:image/png;base64,AAAA) /* ACME */\n',
    });
    const { code, text } = await scan(repo);
    expect(code).toBe(1);
    expect(text).toContain('b.css');
    expect(text).not.toContain('a.css');
  });

  it('skips the content of binary files but checks their names', async () => {
    const binary = Buffer.from('\0\0 ACME');
    const { code, text } = await scan(repository({ 'a.bin': binary, 'img/ACME.bin': binary }));
    expect(code).toBe(1);
    expect(text).toContain('파일 이름');
    expect(text).not.toMatch(/a\.bin|내용/);
  });

  it('reads UTF-16 and CP949 text', async () => {
    // The second is 가짜회사 in CP949.
    const repo = repository({
      'a.txt': Buffer.from('\uFEFF가짜회사', 'utf16le'),
      'b.txt': Buffer.from('b0a1c2a5c8b8bbe7', 'hex'),
    });
    const { text } = await scan(repo);
    expect(text).toContain('a.txt: 금지어');
    expect(text).toContain('b.txt: 금지어');
  });

  it('reads percent escapes and character references', async () => {
    const repo = repository({ 'a.md': `${encodeURIComponent('가짜회사')}\n`, 'b.html': '&#65;CME\n' });
    const { code, text } = await scan(repo);
    expect(code).toBe(1);
    expect(text).toContain('a.md');
    expect(text).toContain('b.html');
  });

  it('checks staged and new files, but not ignored ones', async () => {
    const repo = repository({ '.gitignore': 'secret.txt\n' });
    put(repo, 'secret.txt', 'ACME\n');
    expect((await scan(repo)).code).toBe(0);

    put(repo, 'new.txt', 'ACME\n');
    expect((await scan(repo)).text).toContain('new.txt');
    rmSync(join(repo, 'new.txt'));

    // Staged, then cleaned up in the working tree.
    put(repo, 'staged.txt', 'ACME\n');
    git(repo, 'add', 'staged.txt');
    put(repo, 'staged.txt', 'clean\n');
    expect((await scan(repo)).text).toContain('staged.txt');
  });

  it('checks the whole repository when started in a folder inside it', async () => {
    const repo = repository({ 'worker/a.txt': 'clean\n' });
    put(repo, 'top.txt', 'ACME\n');
    expect((await scan(repo, { cwd: join(repo, 'worker') })).text).toContain('top.txt');
  });

  it('checks every ref: other branches, commit messages, authors, tags and ref names', async () => {
    const repo = repository();
    git(repo, 'checkout', '-q', '-b', 'side');
    const message = commit(repo, 'work for ACME');
    git(repo, 'config', 'user.name', 'tester');
    execFileSync('git', ['commit', '--allow-empty', '-q', '-m', 'x', '--author', 'ZorblatCorp <a@example.com>'], {
      cwd: repo,
      env: { ...process.env, GIT_COMMITTER_NAME: 'tester', GIT_COMMITTER_EMAIL: 'tester@example.com' },
    });
    const author = git(repo, 'rev-parse', 'HEAD');
    git(repo, 'checkout', '-q', 'main');
    git(repo, 'tag', '-a', 'v1', '-m', '가짜회사 release');
    git(repo, 'branch', 'feature/ACME');
    const { code, text } = await scan(repo);
    expect(code).toBe(1);
    expect(text).toContain(`${message.slice(0, 10)}: 금지어 (커밋 정보)`);
    expect(text).toContain(`${author.slice(0, 10)}: 금지어 (커밋 정보)`);
    expect(text).toContain('금지어 (태그 내용)');
    expect(text).toContain('금지어 (브랜치·태그 이름)');
  });

  it('masks a file name that holds a banned word, also an old Korean one', async () => {
    const repo = repository({ '가짜회사.txt': 'clean\n' });
    git(repo, 'mv', '가짜회사.txt', 'clean.txt');
    commit(repo, 'rename');
    const { code, text } = await scan(repo);
    expect(code).toBe(1);
    expect(text).toContain('이름에 금지어');
  });

  it('finds each kind of key', async () => {
    const keys = {
      'anthropic.txt': anthropicKey(),
      'turnstile.txt': `0x4${'AAAAAA'}${'Bc1_'.repeat(7)}`,
      'token.txt': `cfut_${'Ab12'.repeat(10)}0a1b2c3d`,
      'setting.txt': `CLOUDFLARE_API_TOKEN="${'Ab12'.repeat(10)}"`,
      'private.txt': `-----BEGIN ${'RSA PRIVATE'} KEY-----\n${'MIIE'.repeat(20)}`,
    };
    const { code, text } = await scan(repository(keys));
    expect(code).toBe(1);
    for (const name of Object.keys(keys)) expect(text).toContain(`${name}: 키 모양`);
  });

  it('lets public site keys, names of settings and short fake values through', async () => {
    const repo = repository({
      'ok.ts': [
        "export const SITE = '0x4AAAAAAHMccR7cqH2ciV8B';",
        "const TOKEN = 'fake-token-value';",
        'CLOUDFLARE_API_TOKEN=',
        'ANTHROPIC_API_KEY=sk-ant-...',
        'authorization: `Bearer ${token}`',
      ].join('\n'),
    });
    expect((await scan(repo)).code).toBe(0);
  });

  it('leaves key prefixes to the key patterns, not the words', async () => {
    const prefixes = Object.values(KEY_PREFIXES).flat();
    // Made-up words: every run of letters inside a prefix.
    const pieces = [...new Set(prefixes.flatMap((prefix) => prefix.match(/[a-z]{2,}/gi) ?? []))];
    const banned = `${pieces.join('\n')}\n`;
    const alone = prefixes.map((prefix) => `${prefix} ${prefix}...`).join('\n');
    expect((await scan(repository({ 'a.txt': alone }), { banned })).code).toBe(0);

    // The same word after a prefix, next to one, or inside a longer word is still found.
    const piece = pieces[0]!;
    const repo = repository({
      'after.txt': `${prefixes[0]}${piece}`,
      'next.txt': `${piece} ${prefixes[0]}`,
      'inside.txt': `x${prefixes[0]}`,
    });
    const { code, text } = await scan(repo, { banned: `${banned}x${piece}\n` });
    expect(code).toBe(1);
    for (const name of ['after.txt', 'next.txt', 'inside.txt']) expect(text).toContain(`${name}: 금지어`);
  });

  it('fails without a banned list', async () => {
    const { code } = await scan(repository(), { banned: '\n' });
    expect(code).toBe(1);
  });
});
