import { expect, test } from 'vitest';
import { site } from '../../src/data/site';
import { loadBuiltPage } from './load';

const root = loadBuiltPage();

test('one expand row per service, right below its own row', () => {
  for (const s of site.services) {
    const row = root.querySelector(`tr[data-service="${s.id}"]`)!;
    const next = row.nextElementSibling!;
    expect(next.getAttribute('id'), s.id).toBe(s.id);
    expect(next.classList.contains('svc-more'), s.id).toBe(true);
  }
  expect(root.querySelectorAll('tr.svc-more')).toHaveLength(site.services.length);
});

test('no popup dialogs remain', () => {
  expect(root.querySelectorAll('section.details, [role=dialog]')).toHaveLength(0);
});

test('every details link controls its expand row and starts collapsed', () => {
  for (const a of root.querySelectorAll('a.details-link')) {
    const id = a.getAttribute('href')!.slice(1);
    expect(a.getAttribute('aria-controls'), id).toBe(id);
    expect(a.getAttribute('aria-expanded'), id).toBe('false');
    expect(root.querySelector(`tr.svc-more#${id}`), id).not.toBeNull();
  }
});

test('page loads the details script', () => {
  expect(root.querySelectorAll('script').length).toBeGreaterThan(0);
});
