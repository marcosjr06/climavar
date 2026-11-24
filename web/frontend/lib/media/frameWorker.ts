/// <reference lib="webworker" />
// Scene detection, dedupe and JPEG encoding for sampled video frames — off the main thread.
import {
  DEDUPE_HAMMING_DISTANCE,
  JPEG_QUALITY,
  MAX_VIDEO_FRAMES,
  SCENE_CHANGE_THRESHOLD,
  SCENE_THUMB_SIZE,
} from "./config";
import { dHashFromGrey, greyscale, hamming, mostDistinct } from "./hash";

type In =
  | { type: "frame"; t: number; bitmap: ImageBitmap }
  | { type: "finish" };

const ctx = new OffscreenCanvas(SCENE_THUMB_SIZE, SCENE_THUMB_SIZE).getContext("2d", {
  willReadFrequently: true,
}) as OffscreenCanvasRenderingContext2D;

let prev: Float32Array | null = null;
let candidates = 0;
const shots: { t: number; bitmap: ImageBitmap; hash: string }[] = [];

self.onmessage = async (e: MessageEvent<In>) => {
  const msg = e.data;
  if (msg.type === "frame") {
    candidates++;
    const thumb = greyscale(ctx, msg.bitmap, SCENE_THUMB_SIZE, SCENE_THUMB_SIZE);
    let isNewShot = prev === null;
    if (prev) {
      let sum = 0;
      for (let i = 0; i < thumb.length; i++) sum += Math.abs(thumb[i] - prev[i]);
      isNewShot = sum / thumb.length / 255 > SCENE_CHANGE_THRESHOLD;
    }
    prev = thumb;
    if (isNewShot) {
      const hash = dHashFromGrey(greyscale(ctx, msg.bitmap, 9, 8));
      shots.push({ t: msg.t, bitmap: msg.bitmap, hash });
    } else {
      msg.bitmap.close();
    }
    return;
  }

  // finish: dedupe, cap, encode
  const kept: typeof shots = [];
  for (const s of shots) {
    if (kept.some((k) => hamming(k.hash, s.hash) <= DEDUPE_HAMMING_DISTANCE)) s.bitmap.close();
    else kept.push(s);
  }
  const chosen = mostDistinct(kept.map((k) => k.hash), MAX_VIDEO_FRAMES).map((i) => kept[i]);
  kept.forEach((k) => !chosen.includes(k) && k.bitmap.close());

  const frames: { t: number; hash: string; blob: Blob }[] = [];
  for (const c of chosen) {
    const canvas = new OffscreenCanvas(c.bitmap.width, c.bitmap.height);
    (canvas.getContext("2d") as OffscreenCanvasRenderingContext2D).drawImage(c.bitmap, 0, 0);
    c.bitmap.close();
    frames.push({
      t: c.t,
      hash: c.hash,
      blob: await canvas.convertToBlob({ type: "image/jpeg", quality: JPEG_QUALITY }),
    });
  }
  self.postMessage({ frames, shots: shots.length, candidates });
};
