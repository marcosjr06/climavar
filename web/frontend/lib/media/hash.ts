// 64-bit difference hash (dHash): 9x8 greyscale, compare each pixel to its right
// neighbour. Returned as a 16-character hex string.

export function dHashFromGrey(grey: ArrayLike<number>): string {
  // grey is 9 wide x 8 tall, row-major
  let hex = "";
  for (let y = 0; y < 8; y++) {
    let byte = 0;
    for (let x = 0; x < 8; x++) {
      const left = grey[y * 9 + x];
      const right = grey[y * 9 + x + 1];
      byte = (byte << 1) | (left > right ? 1 : 0);
    }
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < a.length; i += 2) {
    let x = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Draw a source into a w x h greyscale array (0..255). */
export function greyscale(ctx: Ctx2D, source: CanvasImageSource, w: number, h: number): Float32Array {
  ctx.canvas.width = w;
  ctx.canvas.height = h;
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) {
    out[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  return out;
}

/** Keep up to `max` hashes, greedily picking the most mutually distinct. Returns indices. */
export function mostDistinct(hashes: string[], max: number): number[] {
  if (hashes.length <= max) return hashes.map((_, i) => i);
  const picked = [0];
  while (picked.length < max) {
    let best = -1;
    let bestDist = -1;
    for (let i = 0; i < hashes.length; i++) {
      if (picked.includes(i)) continue;
      const d = Math.min(...picked.map((p) => hamming(hashes[i], hashes[p])));
      if (d > bestDist) {
        bestDist = d;
        best = i;
      }
    }
    picked.push(best);
  }
  return picked.sort((a, b) => a - b);
}

export const fitLongEdge = (w: number, h: number, max: number) => {
  const s = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
};
