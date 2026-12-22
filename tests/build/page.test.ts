import { describe, expect, test } from 'vitest';
import { site } from '../../src/data/site';
import { STATUS_LABEL } from '../../src/data/types';
import { builtCss, loadBuiltPage } from './load';

const root = loadBuiltPage();
const ids = site.services.map((s) => s.id);

describe('grove', () => {
  const plants = root.querySelectorAll('.grove a.plant');

  test('has one plant per service, in data order', () => {
    expect(plants.map((p) => p.getAttribute('data-toggle'))).toEqual(ids);
  });

  test.each(site.services)('$id: shows the name and the status in words', (s) => {
    const plant = root.querySelector(`.grove [data-toggle="${s.id}"]`)!;
    expect(plant.text).toContain(s.name);
    expect(plant.text).toContain(STATUS_LABEL[s.status]);
    expect(plant.querySelector('img')?.getAttribute('alt')).toBe('');
  });
});

describe('service list', () => {
  test('has one item per service, in data order', () => {
    expect(root.querySelectorAll('li.svc').map((r) => r.getAttribute('data-service'))).toEqual(ids);
  });

  test.each(site.services)('$id: name, summary, status; site link only when url is set', (s) => {
    const row = root.querySelector(`li[data-service="${s.id}"] .svc-row`)!;
    expect(row.querySelector('.svc-name')?.text.trim()).toBe(s.name);
    expect(row.querySelector('.svc-summary')?.text.trim()).toBe(s.summary);
    expect(row.querySelector('.svc-status')?.text.trim()).toBe(STATUS_LABEL[s.status]);
    const link = row.querySelector('.svc-site');
    if (s.url) {
      expect(link?.getAttribute('href')).toBe(s.url);
      expect(link?.getAttribute('rel')).toContain('noopener');
      expect(link?.text).toContain('사이트 열기');
      expect(link?.text).toContain(s.name);
    } else {
      expect(link).toBeNull();
    }
  });
});

describe('opening details', () => {
  test('one panel per service, inside its own list item', () => {
    for (const id of ids) expect(root.querySelector(`li[data-service="${id}"] > .svc-panel`)?.id, id).toBe(id);
    expect(root.querySelectorAll('.svc-panel')).toHaveLength(ids.length);
  });

  test('plant and 자세히 both link to the panel and start collapsed', () => {
    for (const id of ids) {
      const toggles = root.querySelectorAll(`a[data-toggle="${id}"]`);
      expect(toggles, id).toHaveLength(2);
      for (const a of toggles) {
        expect(a.getAttribute('href')).toBe(`#${id}`);
        expect(a.getAttribute('aria-controls')).toBe(id);
        expect(a.getAttribute('aria-expanded')).toBe('false');
      }
      expect(root.querySelector(`li[data-service="${id}"] .svc-more`)?.text).toContain('자세히');
    }
  });

  test('panels are hidden until opened: by :target without JS, by .open with JS', () => {
    const css = builtCss();
    expect(css).toMatch(/\.svc-panel\{[^}]*display:none/);
    expect(css).toMatch(/html:not\(\.js\) \.svc-panel:target,\s*\.svc-panel\.open\{display:block\}/);
  });
});

describe('page content', () => {
  test('h1 is the GGG title', () => {
    expect(root.querySelector('h1')?.text.replace(/\s+/g, ' ').trim()).toBe('GGG Greater Good Grove');
  });

  test('tagline, now and about are on the page', () => {
    expect(root.querySelector('.tagline')?.text).toBe(site.tagline);
    expect(root.querySelector('#now')?.text).toContain(site.now.date);
    expect(root.querySelector('#now')?.text).toContain(site.now.text);
    for (const line of site.about) expect(root.querySelector('#about')?.text).toContain(line);
  });

  test('contact links match data, external ones have rel=noopener', () => {
    const links = root.querySelectorAll('.contacts a');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(site.contacts.map((c) => c.url));
    for (const a of links) {
      if (a.getAttribute('href')!.startsWith('https://')) expect(a.getAttribute('rel')).toContain('noopener');
    }
  });

  test('no external stylesheets, scripts or fonts', () => {
    for (const l of root.querySelectorAll('link[rel=stylesheet]')) expect(l.getAttribute('href')).not.toMatch(/^https?:/);
    for (const s of root.querySelectorAll('script[src]')) expect(s.getAttribute('src')).not.toMatch(/^https?:/);
    expect(builtCss()).not.toMatch(/url\(\s*["']?https?:/);
  });

  test('has description, og:title and icon', () => {
    expect(root.querySelector('meta[name=description]')?.getAttribute('content')).toBe(site.tagline);
    expect(root.querySelector('meta[property="og:title"]')).not.toBeNull();
    expect(root.querySelector('link[rel=icon]')).not.toBeNull();
  });
});

test('long unbroken names and summaries wrap instead of overflowing', () => {
  for (const sel of ['.svc-name', '.svc-summary', '.plant-name']) {
    const rules = builtCss().match(new RegExp(`[^}]*${sel.replace('.', '\\.')}[^{]*\\{[^}]*\\}`, 'g')) ?? [];
    expect(rules.some((r) => /overflow-wrap:\s*anywhere/.test(r)), sel).toBe(true);
  }
});

test('no gradients, shadows or motion', () => {
  expect(builtCss()).not.toMatch(/gradient\(|box-shadow|transition|animation|@keyframes/);
});
