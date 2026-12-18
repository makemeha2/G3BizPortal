import { readFileSync } from 'node:fs';
import { parse, type HTMLElement } from 'node-html-parser';

/** Parse the built dist/index.html (run `astro build` first; `npm test` does). */
export function loadBuiltPage(): HTMLElement {
  return parse(readFileSync('dist/index.html', 'utf8'));
}
