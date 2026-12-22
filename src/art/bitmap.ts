import { crc32, deflateSync } from 'node:zlib';

/** A small canvas of '#rrggbb' pixels that can be saved as PNG. Unset pixels are transparent. */
export class Bitmap {
  readonly w: number;
  readonly h: number;
  private readonly px: (string | undefined)[];

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.px = new Array(w * h);
  }

  get(x: number, y: number): string | undefined {
    return this.inside(x, y) ? this.px[y * this.w + x] : undefined;
  }

  /** Pixels outside the bitmap are ignored, so shapes may run over the edge. */
  set(x: number, y: number, color: string): void {
    if (this.inside(x, y)) this.px[y * this.w + x] = color;
  }

  rect(x: number, y: number, w: number, h: number, color: string): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, color);
  }

  /** Copies another bitmap onto this one, keeping what is under its transparent pixels. */
  draw(src: Bitmap, x: number, y: number): void {
    for (let j = 0; j < src.h; j++) {
      for (let i = 0; i < src.w; i++) {
        const color = src.get(i, j);
        if (color) this.set(x + i, y + j, color);
      }
    }
  }

  /** Each pixel becomes a scale × scale block. */
  toPng(scale = 1): Buffer {
    const w = this.w * scale;
    const h = this.h * scale;
    const stride = 1 + w * 4; // every PNG row starts with a filter byte (0 = none)
    const raw = Buffer.alloc(stride * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const color = this.get(Math.floor(x / scale), Math.floor(y / scale));
        if (color) raw.writeUInt32BE(parseInt(color.slice(1) + 'ff', 16), y * stride + 1 + x * 4);
      }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(w, 0);
    header.writeUInt32BE(h, 4);
    header.set([8, 6, 0, 0, 0], 8); // 8 bits per channel, RGBA
    return Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw, { level: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ]);
  }

  toDataUri(): string {
    return `data:image/png;base64,${this.toPng().toString('base64')}`;
  }

  private inside(x: number, y: number): boolean {
    return x >= 0 && x < this.w && y >= 0 && y < this.h;
  }
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}
