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

test('long unbroken names, summaries and panel titles wrap instead of overflowing', () => {
  const css = readdirSync('dist/_astro')
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(`dist/_astro/${f}`, 'utf8'))
    .join('');
  for (const sel of ['.svc-name', '.svc-summary', '.details-bar h2']) {
    const rules = css.match(new RegExp(`[^}]*${sel.replace('.', '\\.')}[^{]*\\{[^}]*\\}`, 'g')) ?? [];
    expect(rules.some((r) => /overflow-wrap:\s*anywhere/.test(r)), sel).toBe(true);
  }
});
