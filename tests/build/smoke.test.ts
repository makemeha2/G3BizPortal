import { expect, test } from 'vitest';
import { loadBuiltPage } from './load';

test('built page is Korean and titled GGG', () => {
  const root = loadBuiltPage();
  expect(root.querySelector('html')?.getAttribute('lang')).toBe('ko');
  expect(root.querySelector('title')?.text).toContain('GGG');
});
