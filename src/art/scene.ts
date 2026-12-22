import type { Service } from '../data/types';
import { Bitmap } from './bitmap';
import { drawPlant, PLANT_H, PLANT_W, plantKind } from './plants';

const SKY = '#d5ebdc';
const SOIL = '#173d2b';
const HILLS = [
  { color: '#bfdfc8', height: 24, radius: 9 },
  { color: '#a3cfb0', height: 12, radius: 7 },
];
const TILE_W = 480;

/** Repeatable "random" numbers, so every build draws the same forest. */
function lehmer(seed: number): () => number {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

/**
 * One row of forest without plants: sky, far treeline, grass, then groundH pixels of soil.
 * The left and right edges meet, so it repeats across any page width.
 */
export function sceneTile(rowH: number, groundH: number, width = TILE_W): Bitmap {
  const b = new Bitmap(width, rowH);
  const random = lehmer(7);
  const ground = rowH - groundH;
  b.rect(0, 0, width, rowH, SKY);
  for (const { color, height, radius } of HILLS) {
    b.rect(0, ground - height, width, height, color);
    for (let x = 0; x < width; x += radius * 1.3) {
      const r = Math.floor(radius * (0.6 + random() * 0.7));
      const cx = Math.floor(x);
      const cy = ground - height + Math.floor(random() * 4);
      for (let j = -r; j <= r; j++) {
        for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) b.set((cx + i + width) % width, cy + j, color);
      }
    }
  }
  b.rect(0, ground, width, groundH, SOIL);
  for (let x = 0; x < width; x++) {
    const k = random();
    const blade = k > 0.86 ? 2 : k > 0.6 ? 1 : 0;
    b.rect(x, ground - blade, 1, blade === 2 ? 4 : 3, k > 0.5 ? '#36964a' : '#1f6b3a');
  }
  return b;
}

const LETTER_G = ['.#####.', '##...##', '##.....', '##..###', '##...##', '##...##', '.#####.'];
const OG_W = 240;
const OG_H = 126;
const OG_GROUND = 14;

/** Link preview picture: GGG over the first six services' plants. Save it at 5× for 1200×630. */
export function ogImage(services: Service[]): Bitmap {
  const b = sceneTile(OG_H, OG_GROUND, OG_W);
  const dot = 3;
  const letterW = LETTER_G[0].length * dot;
  const gap = 2 * dot;
  const left = Math.floor((OG_W - (letterW * 3 + gap * 2)) / 2);
  for (let n = 0; n < 3; n++) {
    LETTER_G.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (ch === '#') b.rect(left + n * (letterW + gap) + i * dot, 16 + j * dot, dot, dot, SOIL);
      }),
    );
  }
  const shown = services.slice(0, 6);
  const slot = (OG_W - 20) / shown.length;
  shown.forEach((s, i) => {
    const x = Math.round(10 + slot * (i + 0.5) - PLANT_W / 2);
    b.draw(drawPlant(plantKind(s)), x, OG_H - OG_GROUND - PLANT_H + 2);
  });
  return b;
}
