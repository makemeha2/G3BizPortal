import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { site } from '../../src/data/site';
import { usedCharacters } from '../../src/fonts/subset';
import { builtCss, loadBuiltPage } from './load';

describe('pixel fonts', () => {
  test.each(['Galmuri11', 'Galmuri11-Bold', 'Galmuri14'])('%s is served by the site itself, under 100KB', (name) => {
    expect(builtCss()).toContain(`/fonts/${name}.woff2`);
    const font = readFileSync(`dist/fonts/${name}.woff2`);
    expect(font.subarray(0, 4).toString()).toBe('wOF2');
    expect(font.length).toBeLessThan(100_000);
  });

  test('cover every character on the page and the label the script swaps in', () => {
    const chars = new Set(usedCharacters());
    const page = loadBuiltPage().querySelector('body')!.text + JSON.stringify(site) + '접기';
    const missing = [...new Set(page)].filter((c) => c.trim() && !chars.has(c));
    expect(missing).toEqual([]);
  });
});

test('link preview picture is a 1200×630 png at the advertised address', () => {
  const root = loadBuiltPage();
  expect(root.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://g3biz.kr/og.png');
  const png = readFileSync('dist/og.png');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  expect(existsSync('dist/og.jpg')).toBe(false);
});
