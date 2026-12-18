import { expect, test } from 'vitest';
import { site } from '../../src/data/site';
import { loadBuiltPage } from './load';

const root = loadBuiltPage();

test('one details panel per service, ids match data order', () => {
  expect(root.querySelectorAll('section.details').map((s) => s.id)).toEqual(site.services.map((s) => s.id));
});

test('every details link points at an existing panel', () => {
  for (const a of root.querySelectorAll('a.details-link')) {
    const id = a.getAttribute('href')!.slice(1);
    expect(root.querySelector(`section.details#${id}`), id).not.toBeNull();
  }
});

test('page loads the details script', () => {
  expect(root.querySelectorAll('script').length).toBeGreaterThan(0);
});
