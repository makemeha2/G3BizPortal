import { Bitmap } from './bitmap';

/*
 * The brown band under the grove. One bitmap pixel is one dot, shown 3× on screen
 * (site.css). The dots are written out as in the approved mockup.
 */

/** How many dots of the grove's soil hang down in each column. The two ends meet. */
const EDGE_DEPTHS = '11223321112211233322111221112321';

/** Little stones: [x, y, width, color]. None touches the edge of the tile. */
const SPECKS: readonly (readonly [number, number, number, string])[] = [
  [7, 4, 3, '#5d3920'],
  [8, 5, 2, '#5d3920'],
  [14, 13, 1, '#7f5433'],
  [25, 17, 2, '#7f5433'],
  [38, 8, 1, '#5d3920'],
  [40, 20, 3, '#5d3920'],
  [41, 21, 1, '#5d3920'],
  [55, 3, 2, '#7f5433'],
  [63, 14, 2, '#5d3920'],
  [64, 15, 2, '#5d3920'],
  [78, 6, 1, '#7f5433'],
  [84, 19, 3, '#7f5433'],
  [91, 11, 2, '#5d3920'],
];

/** The ragged top border: grove soil reaching down into the band. Repeats left to right. */
export function soilEdge(): Bitmap {
  const b = new Bitmap(EDGE_DEPTHS.length, 3);
  [...EDGE_DEPTHS].forEach((depth, x) => b.rect(x, 0, 1, Number(depth), '#173d2b'));
  return b;
}

/** A transparent tile of sparse stones, repeated over the band's brown. */
export function soilSpecks(): Bitmap {
  const b = new Bitmap(96, 24);
  for (const [x, y, w, color] of SPECKS) b.rect(x, y, w, 1, color);
  return b;
}
