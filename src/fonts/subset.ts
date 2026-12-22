import { globSync, readFileSync } from 'node:fs';
import subsetFont from 'subset-font';

/** Full Galmuri fonts (OFL-1.1, see galmuri/LICENSE.txt): about 500KB each, too heavy to serve whole. */
export const PIXEL_FONTS = ['Galmuri11', 'Galmuri11-Bold', 'Galmuri14'];

/** Every character in the site's own sources, which is a superset of what the page can show. */
export function usedCharacters(): string {
  const files = globSync('src/{components,data,pages,scripts}/**/*.{astro,ts}');
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
  return [...new Set([...ascii, ...files.flatMap((f) => [...readFileSync(f, 'utf8')])])].join('');
}

/** The named font as woff2, cut down to the characters the site uses. */
export function pixelFont(name: string): Promise<Buffer> {
  return subsetFont(readFileSync(`src/fonts/galmuri/${name}.woff2`), usedCharacters(), {
    targetFormat: 'woff2',
    preserveNameIds: [0, 13, 14], // copyright and licence must travel with every copy (OFL)
  });
}
