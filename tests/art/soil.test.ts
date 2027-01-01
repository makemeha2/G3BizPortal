import { describe, expect, test } from 'vitest';
import type { Bitmap } from '../../src/art/bitmap';
import { soilEdge, soilSpecks } from '../../src/art/soil';

/** Every set pixel as [x, y, color]. */
function pixels(b: Bitmap): [number, number, string][] {
  const out: [number, number, string][] = [];
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      const color = b.get(x, y);
      if (color) out.push([x, y, color]);
    }
  }
  return out;
}

describe('soilEdge', () => {
  const edge = soilEdge();
  /** How many dots hang down in column x, counted from the top without gaps. */
  const depth = (x: number) => {
    let y = 0;
    while (edge.get(x, y)) y++;
    return y;
  };

  test('is only the soil colour of the grove', () => {
    expect([...new Set(pixels(edge).map(([, , c]) => c))]).toEqual(['#173d2b']);
  });

  test('hangs 1 to 3 dots in every column, without gaps', () => {
    for (let x = 0; x < edge.w; x++) {
      expect(depth(x), `column ${x}`).toBeGreaterThanOrEqual(1);
      expect(depth(x), `column ${x}`).toBeLessThanOrEqual(3);
      expect(pixels(edge).filter(([px]) => px === x)).toHaveLength(depth(x));
    }
  });

  test('repeats without a step at the seam', () => {
    expect(Math.abs(depth(0) - depth(edge.w - 1))).toBeLessThanOrEqual(1);
  });

  test('is the same picture every time', () => {
    expect(soilEdge().toDataUri()).toBe(edge.toDataUri());
  });
});

describe('soilSpecks', () => {
  const specks = soilSpecks();
  const set = pixels(specks);

  test('uses only the two speck colours, sparsely', () => {
    expect([...new Set(set.map(([, , c]) => c))].sort()).toEqual(['#5d3920', '#7f5433']);
    expect(set.length / (specks.w * specks.h)).toBeLessThan(0.02);
  });

  test('no speck is cut by the edge of the tile, so it repeats cleanly', () => {
    for (const [x, y] of set) {
      expect(x > 0 && x < specks.w - 1 && y > 0 && y < specks.h - 1, `${x},${y}`).toBe(true);
    }
  });

  test('is the same picture every time', () => {
    expect(soilSpecks().toDataUri()).toBe(specks.toDataUri());
  });
});
