import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { site } from '../../src/data/site';
import { STATUS_LABEL } from '../../src/data/types';
import { loadBuiltPage } from './load';

const root = loadBuiltPage();

describe('services table', () => {
  const rows = root.querySelectorAll('tr[data-service]');

  test('has one row per service, in data order', () => {
    expect(rows.map((r) => r.getAttribute('data-service'))).toEqual(site.services.map((s) => s.id));
  });

  test.each(site.services)('$id: name links only when url is set', (s) => {
    const nameCell = root.querySelector(`tr[data-service="${s.id}"] .svc-name`)!;
    const link = nameCell.querySelector('a');
    if (s.url) expect(link?.getAttribute('href')).toBe(s.url);
    else expect(link).toBeNull();
    expect(nameCell.text).toContain(s.name);
  });

  test.each(site.services)('$id: status label and details link', (s) => {
    const row = root.querySelector(`tr[data-service="${s.id}"]`)!;
    expect(row.querySelector('.svc-status')?.text.trim()).toBe(STATUS_LABEL[s.status]);
    expect(row.querySelector('a.details-link')?.getAttribute('href')).toBe(`#${s.id}`);
  });
});

describe('service icon buttons', () => {
  test.each(site.services)('$id: three aligned slots: site, repo, details', (s) => {
    const slots = root.querySelectorAll(`tr[data-service="${s.id}"] .svc-icons > *`);
    expect(slots).toHaveLength(3);
    const [siteSlot, repoSlot, detailsSlot] = slots;
    if (s.url) expect(siteSlot.getAttribute('href')).toBe(s.url);
    else expect(siteSlot.tagName).not.toBe('A');
    if (s.repo) expect(repoSlot.getAttribute('href')).toBe(s.repo);
    else expect(repoSlot.tagName).not.toBe('A');
    expect(detailsSlot.getAttribute('href')).toBe(`#${s.id}`);
  });

  test('every icon link is an svg with an accessible name and a tooltip, no visible text', () => {
    const links = root.querySelectorAll('.svc-icons a');
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) {
      expect(a.querySelector('svg'), a.toString()).not.toBeNull();
      expect(a.getAttribute('aria-label')).toBeTruthy();
      expect(a.getAttribute('title')).toBeTruthy();
      expect(a.text.trim()).toBe('');
    }
  });

  test('external icon links open in a new tab with rel=noopener', () => {
    for (const a of root.querySelectorAll('.svc-icons a.site-link, .svc-icons a.repo-link')) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
    }
  });

  test('heyso-minigames links its public GitHub repo', () => {
    expect(site.services.find((s) => s.id === 'heyso-minigames')?.repo).toBe(
      'https://github.com/makemeha2/HeysoMiniGames',
    );
  });
});

describe('page content', () => {
  test('h1 is the GGG title', () => {
    expect(root.querySelector('h1')?.text).toContain('GGG — Greater Good Grove');
  });

  test('now section shows the date', () => {
    expect(root.querySelector('#now')?.text).toContain(site.now.date);
  });

  test('contact links match data, external ones have rel=noopener', () => {
    const links = root.querySelectorAll('.contacts a');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(site.contacts.map((c) => c.url));
    for (const a of links) {
      if (a.getAttribute('href')!.startsWith('https://')) expect(a.getAttribute('rel')).toContain('noopener');
    }
  });

  test('no external stylesheets or scripts', () => {
    for (const l of root.querySelectorAll('link[rel=stylesheet]')) expect(l.getAttribute('href')).not.toMatch(/^https?:/);
    for (const s of root.querySelectorAll('script[src]')) expect(s.getAttribute('src')).not.toMatch(/^https?:/);
  });

  test('has description, og:title and icon', () => {
    expect(root.querySelector('meta[name=description]')?.getAttribute('content')).toBe(site.tagline);
    expect(root.querySelector('meta[property="og:title"]')).not.toBeNull();
    expect(root.querySelector('link[rel=icon]')).not.toBeNull();
  });
});

test('long unbroken names and summaries wrap instead of overflowing', () => {
  const css = readdirSync('dist/_astro')
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(`dist/_astro/${f}`, 'utf8'))
    .join('');
  for (const sel of ['.svc-name', '.svc-summary']) {
    const rules = css.match(new RegExp(`[^}]*${sel.replace('.', '\\.')}[^{]*\\{[^}]*\\}`, 'g')) ?? [];
    expect(rules.some((r) => /overflow-wrap:\s*anywhere/.test(r)), sel).toBe(true);
  }
});

const builtCss = () =>
  readdirSync('dist/_astro')
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(`dist/_astro/${f}`, 'utf8'))
    .join('');

test('Nanum Gothic is self-hosted and used as the body font', () => {
  const css = builtCss();
  const faces = css.match(/@font-face\{[^}]*Nanum Gothic[^}]*\}/g) ?? [];
  expect(faces.length).toBeGreaterThan(0);
  for (const f of faces) expect(f).not.toMatch(/url\(\s*["']?https?:/);
  expect(css).toMatch(/--font:\s*["']?Nanum Gothic/);
});

test('page is wide on desktop (1200px)', () => {
  expect(builtCss()).toMatch(/\.page\{[^}]*max-width:1200px/);
});

test('screenshots share one row, at most a third of the width each', () => {
  expect(builtCss()).toMatch(/\.details-shots a\{[^}]*max-width:calc\(33\.333% - 8px\)/);
});

test('expand rows are hidden until opened', () => {
  const css = builtCss();
  expect(css).toMatch(/\.services>tbody>tr\.svc-more\{display:none\}/);
  expect(css).toMatch(/\.js \.services>tbody>tr\.svc-more\.open\{/);
});
