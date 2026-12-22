import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { parse, type HTMLElement } from 'node-html-parser';

/** Parse the built dist/index.html (run `astro build` first; `npm test` does). */
export function loadBuiltPage(): HTMLElement {
  return parse(readFileSync('dist/index.html', 'utf8'));
}

/** All CSS of the built page: stylesheet files plus inline <style> blocks. */
export function builtCss(): string {
  const files = existsSync('dist/_astro') ? readdirSync('dist/_astro').filter((f) => f.endsWith('.css')) : [];
  const inline = loadBuiltPage().querySelectorAll('style').map((s) => s.text);
  return [...files.map((f) => readFileSync(`dist/_astro/${f}`, 'utf8')), ...inline].join('');
}
