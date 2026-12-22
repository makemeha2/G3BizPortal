import { describe, expect, test } from 'vitest';
import { Bitmap } from '../../src/art/bitmap';
import { drawPlant, plantKind, PLANT_H, PLANT_W, type PlantKind } from '../../src/art/plants';
import { ogImage, sceneTile } from '../../src/art/scene';
import { site } from '../../src/data/site';

const KINDS: PlantKind[] = ['oak', 'pine', 'fruit', 'sprout', 'stump', 'stump-shoot'];

/** Width and height from a PNG's IHDR chunk. */
const pngSize = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

describe('plantKind', () => {
  test.each([
    [{ status: 'running' }, 'oak'],
    [{ status: 'running', tree: 'pine' }, 'pine'],
    [{ status: 'running', tree: 'fruit' }, 'fruit'],
    [{ status: 'coming-soon' }, 'sprout'],
    [{ status: 'archived' }, 'stump'],
    [{ status: 'archived', regrowing: true }, 'stump-shoot'],
  ] as const)('%o → %s', (service, kind) => {
    expect(plantKind(service)).toBe(kind);
  });
});

describe('drawPlant', () => {
  test('every kind is a different picture', () => {
    expect(new Set(KINDS.map((k) => drawPlant(k).toDataUri())).size).toBe(KINDS.length);
  });

  test.each(KINDS)('%s stands on the ground: its bottom row is not empty', (kind) => {
    const b = drawPlant(kind);
    const bottom = Array.from({ length: PLANT_W }, (_, x) => b.get(x, PLANT_H - 1));
    expect(bottom.some(Boolean)).toBe(true);
  });
});

describe('png', () => {
  test('has the PNG signature and the scaled size', () => {
    const png = new Bitmap(3, 2).toPng(4);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(pngSize(png)).toEqual([12, 8]);
  });

  test('scene tile is as tall as its row, soil fills the bottom', () => {
    const tile = sceneTile(80, 20);
    expect(tile.h).toBe(80);
    expect(tile.get(5, 79)).toBe('#173d2b');
    expect(tile.get(5, 0)).toBe('#d5ebdc');
  });

  test('share image is 1200×630', () => {
    expect(pngSize(ogImage(site.services).toPng(5))).toEqual([1200, 630]);
  });
});
