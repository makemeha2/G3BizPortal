import type { Service } from '../data/types';
import { Bitmap } from './bitmap';

export type PlantKind = 'oak' | 'pine' | 'fruit' | 'sprout' | 'stump' | 'stump-shoot';

export const PLANT_W = 36;
export const PLANT_H = 56;

/** Which plant stands for a service: its status decides, `tree` only picks the kind of grown tree. */
export function plantKind(s: Pick<Service, 'status' | 'tree' | 'regrowing'>): PlantKind {
  if (s.status === 'coming-soon') return 'sprout';
  if (s.status === 'archived') return s.regrowing ? 'stump-shoot' : 'stump';
  return s.tree ?? 'oak';
}

// Palettes run from outline (o) through shadow (a) to highlight (d/e).
const LEAF = { o: '#123c2a', a: '#1f6b3a', b: '#36964a', c: '#77bf55', d: '#c0e06f' };
const NEEDLE = { o: '#0f3734', a: '#17584a', b: '#26795a', c: '#4ba06c', d: '#8ccb85' };
const WOOD = { o: '#3a2418', a: '#6e4527', b: '#9a6a3c', c: '#d2a467', e: '#efd09a' };

/** 4×4 ordered dither, -0.5 … 0.44: gives the leaves their grain. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dither = (x: number, y: number) => BAYER[(y % 4) * 4 + (x % 4)] / 16 - 0.5;

type Circle = [cx: number, cy: number, r: number];

const OAK_CROWN: Circle[] = [
  [18, 24, 13], [8, 27, 7.4], [28, 27, 7.4], [11, 17, 8.4], [25, 17, 8.4], [18, 10, 9], [18, 31, 7],
];
const FRUIT_CROWN: Circle[] = [
  [18, 26, 11], [9, 28, 7], [27, 28, 7], [13, 20, 7.4], [23, 20, 7.4], [18, 17, 6],
];
const FRUITS = [[9, 26], [16, 20], [25, 22], [20, 29], [12, 32], [28, 30]];
const PINE_TIERS = [[34, 49, 14], [23, 39, 11.5], [12, 29, 9], [3, 18, 6]]; // top, bottom, half width

// Right-hand leaves; the left one is the mirror image.
const BIG_LEAF = ['..ooooo.', '.occdddo', 'occccddo', 'obbcccoo', '.obboo..', '..oo....'];
const SMALL_LEAF = ['.ooo', 'occo', 'obo.', '.o..'];

export function drawPlant(kind: PlantKind): Bitmap {
  const b = new Bitmap(PLANT_W, PLANT_H);
  switch (kind) {
    case 'oak':
      trunk(b, 15, 6, 34);
      crown(b, OAK_CROWN);
      break;
    case 'fruit':
      trunk(b, 15, 6, 34);
      crown(b, FRUIT_CROWN);
      for (const [x, y] of FRUITS) {
        b.rect(x, y, 2, 2, '#dd3b2a');
        b.set(x, y, '#ff9c7a');
        b.set(x + 1, y + 1, '#8f1d1d');
      }
      break;
    case 'pine':
      trunk(b, 16, 4, 46);
      pine(b);
      break;
    case 'sprout':
      for (let y = 0; y < 4; y++) {
        for (let x = 11 - y * 2; x < 24 + y * 2; x++) {
          b.set(x, PLANT_H - 4 + y, y === 0 || (x + y) % 5 === 0 ? WOOD.b : WOOD.a);
        }
      }
      shoot(b, 17, PLANT_H - 5, 12, BIG_LEAF, 2);
      break;
    case 'stump':
    case 'stump-shoot':
      stump(b);
      if (kind === 'stump-shoot') shoot(b, 25, 40, 8, SMALL_LEAF, 1);
      break;
  }
  return b;
}

function trunk(b: Bitmap, left: number, width: number, top: number): void {
  for (let y = top; y < PLANT_H; y++) {
    const flare = Math.max(0, y - (PLANT_H - 3)); // roots spread over the last two rows
    for (let i = -flare; i < width + flare; i++) {
      const edge = i === -flare || i === width + flare - 1;
      b.set(left + i, y, edge ? WOOD.o : i < width / 2 ? WOOD.b : WOOD.a);
    }
  }
}

/** Overlapping balls of leaves, lit from the top left; later circles are in front. */
function crown(b: Bitmap, circles: Circle[]): void {
  const front = (x: number, y: number) => circles.findLast(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r);
  for (let y = 0; y < PLANT_H; y++) {
    for (let x = 0; x < PLANT_W; x++) {
      const ball = front(x, y);
      if (!ball) continue;
      if (!front(x - 1, y) || !front(x + 1, y) || !front(x, y - 1) || !front(x, y + 1)) {
        b.set(x, y, LEAF.o);
        continue;
      }
      const [cx, cy, r] = ball;
      const light = (-0.55 * (x - cx) - 0.75 * (y - cy)) / r + dither(x, y) * 0.4 + (18 - y) * 0.012;
      b.set(x, y, light > 0.62 ? LEAF.d : light > 0.18 ? LEAF.c : light > -0.38 ? LEAF.b : LEAF.a);
    }
  }
}

function pine(b: Bitmap): void {
  for (const [top, bottom, half] of PINE_TIERS) {
    for (let y = top; y < bottom; y++) {
      const depth = (y - top) / (bottom - top);
      const reach = Math.max(0.6, (half * (y - top + 1)) / (bottom - top)) - (y % 3 === 0 ? 1 : 0); // ragged edge
      for (let x = 0; x < PLANT_W; x++) {
        const dx = x - 17.5;
        if (Math.abs(dx) > reach) continue;
        const edge = Math.abs(dx) > reach - 1 || y === bottom - 1;
        const light = -dx / half - depth * 0.9 + 0.5 + dither(x, y) * 0.5;
        b.set(x, y, edge ? NEEDLE.o : light > 0.75 ? NEEDLE.d : light > 0.25 ? NEEDLE.c : light > -0.3 ? NEEDLE.b : NEEDLE.a);
      }
    }
  }
}

function stump(b: Bitmap): void {
  for (let y = 40; y < PLANT_H; y++) {
    const flare = Math.max(0, y - 51);
    for (let x = 7 - flare; x < 29 + flare; x++) {
      const edge = x === 7 - flare || x === 28 + flare;
      const bark = (x * 7 + Math.floor(y / 5) * 3) % 6 === 0;
      b.set(x, y, edge || bark ? WOOD.o : x < 15 ? WOOD.b : WOOD.a);
    }
  }
  for (let y = 34; y < 47; y++) {
    for (let x = 6; x < 30; x++) {
      const r = Math.hypot((x - 17.5) / 11.2, (y - 40) / 5.4);
      if (r > 1) continue;
      b.set(x, y, r > 0.88 ? WOOD.o : r > 0.66 ? WOOD.c : r > 0.5 ? WOOD.b : r > 0.28 ? WOOD.e : r > 0.15 ? WOOD.b : WOOD.e);
    }
  }
}

/** A stem with two leaves; the left leaf sits `drop` pixels lower. */
function shoot(b: Bitmap, x: number, base: number, height: number, leaf: string[], drop: number): void {
  for (let i = 0; i < height; i++) b.set(x, base - i, i % 2 ? LEAF.b : LEAF.a);
  const top = base - height - leaf.length + 3;
  leaf.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === '.') return;
      const color = LEAF[ch as keyof typeof LEAF];
      b.set(x + 1 + i, top + j, color);
      b.set(x - 1 - i, top + j + drop, color);
    }),
  );
}
