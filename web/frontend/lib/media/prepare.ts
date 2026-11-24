// In-browser preparation: send detection providers as little as possible.
// Nothing here is logged or stored.
import type { Modality } from "@/lib/deepfake/types";
import {
  AUDIO_LEAD_IN_SECONDS,
  AUDIO_SAMPLE_RATE,
  AUDIO_SEGMENT_SECONDS,
  AUDIO_WINDOW_MS,
  MAX_DECODE_BYTES,
  MAX_LONG_EDGE,
  SPEECH_RMS_THRESHOLD,
  VIDEO_SAMPLES_PER_SECOND,
  VIDEO_WINDOW_SECONDS,
} from "./config";
import { dHashFromGrey, fitLongEdge, greyscale } from "./hash";

export interface PreparedItem {
  file: File;
  kind: Modality;
  hash?: string;
}

export type PrepSummary =
  | { type: "image" }
  | { type: "video"; frames: number; scenes: number; truncated: boolean }
  | { type: "audio"; seconds: number }
  | { type: "noSpeech" }
  | { type: "fallback" };

export interface Prepared {
  items: PreparedItem[];
  summaries: PrepSummary[];
}

export type Progress = (stage: "video" | "audio" | "image", fraction: number) => void;

const stem = (name: string) => name.replace(/\.[^.]+$/, "") || "media";

// ---------- image ----------

async function prepareImage(file: File): Promise<Prepared> {
  try {
    const bitmap = await createImageBitmap(file);
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const hash = dHashFromGrey(greyscale(ctx, bitmap, 9, 8));
    let out = file;
    if (Math.max(bitmap.width, bitmap.height) > MAX_LONG_EDGE && file.type !== "image/gif") {
      const { width, height } = fitLongEdge(bitmap.width, bitmap.height, MAX_LONG_EDGE);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
      // JPEG stays JPEG; anything else becomes PNG so transparency is preserved
      // (the service refuses transparent images and must still see the alpha).
      const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.9));
      if (blob) out = new File([blob], `${stem(file.name)}.${type === "image/jpeg" ? "jpg" : "png"}`, { type });
    }
    bitmap.close();
    return { items: [{ file: out, kind: "image", hash }], summaries: [{ type: "image" }] };
  } catch {
    return { items: [{ file, kind: "image" }], summaries: [] };
  }
}

// ---------- audio ----------

function encodeWav(samples: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

/** Returns null when the browser cannot decode the audio. */
async function prepareAudio(
  file: File,
): Promise<{ item: PreparedItem | null; summary: PrepSummary } | null> {
  let decoded: AudioBuffer;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new Ctx();
    decoded = await ac.decodeAudioData(await file.arrayBuffer());
    void ac.close();
  } catch {
    return null;
  }

  const rate = decoded.sampleRate;
  const win = Math.max(1, Math.round((rate * AUDIO_WINDOW_MS) / 1000));
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, c) => decoded.getChannelData(c));
  let firstSpeech = -1;
  for (let start = 0; start + win <= decoded.length; start += win) {
    let sum = 0;
    for (const ch of channels) for (let i = start; i < start + win; i++) sum += ch[i] * ch[i];
    if (Math.sqrt(sum / (win * channels.length)) > SPEECH_RMS_THRESHOLD) {
      firstSpeech = start;
      break;
    }
  }
  if (firstSpeech < 0) return { item: null, summary: { type: "noSpeech" } };

  const offset = Math.max(0, firstSpeech / rate - AUDIO_LEAD_IN_SECONDS);
  const seconds = Math.min(AUDIO_SEGMENT_SECONDS, decoded.duration - offset);
  const offline = new OfflineAudioContext(1, Math.ceil(seconds * AUDIO_SAMPLE_RATE), AUDIO_SAMPLE_RATE);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0, offset, seconds);
  const rendered = await offline.startRendering();
  const wav = encodeWav(rendered.getChannelData(0), AUDIO_SAMPLE_RATE);
  return {
    item: { file: new File([wav], `${stem(file.name)}-segment.wav`, { type: "audio/wav" }), kind: "audio" },
    summary: { type: "audio", seconds: Math.round(seconds) },
  };
}

// ---------- video ----------

const once = (el: HTMLMediaElement, ev: string, timeoutMs = 10000) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), timeoutMs);
    el.addEventListener(ev, () => (clearTimeout(t), resolve()), { once: true });
    el.addEventListener("error", () => (clearTimeout(t), reject(new Error("decode"))), { once: true });
  });

/** Returns null when frames cannot be extracted in this browser. */
async function extractFrames(
  file: File,
  onProgress: Progress,
  signal?: AbortSignal,
): Promise<{ items: PreparedItem[]; summary: PrepSummary } | null> {
  if (typeof OffscreenCanvas === "undefined" || typeof Worker === "undefined") return null;
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  const worker = new Worker(new URL("./frameWorker.ts", import.meta.url), { type: "module" });
  try {
    await once(video, "loadeddata");
    if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration <= 0) return null;
    const window = Math.min(video.duration, VIDEO_WINDOW_SECONDS);
    const step = 1 / VIDEO_SAMPLES_PER_SECOND;
    const { width, height } = fitLongEdge(video.videoWidth, video.videoHeight, MAX_LONG_EDGE);
    const total = Math.max(1, Math.floor(window / step));
    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw new DOMException("aborted", "AbortError");
      const t = Math.min(i * step, Math.max(0, video.duration - 0.05));
      video.currentTime = t;
      await once(video, "seeked");
      const bitmap = await createImageBitmap(video, { resizeWidth: width, resizeHeight: height });
      worker.postMessage({ type: "frame", t, bitmap }, [bitmap]);
      onProgress("video", (i + 1) / total);
    }
    const result = await new Promise<{ frames: { t: number; hash: string; blob: Blob }[]; shots: number }>(
      (resolve, reject) => {
        worker.onmessage = (e) => resolve(e.data);
        worker.onerror = () => reject(new Error("worker"));
        worker.postMessage({ type: "finish" });
      },
    );
    if (result.frames.length === 0) return null;
    return {
      items: result.frames.map((f, i) => ({
        file: new File([f.blob], `${stem(file.name)}-frame${i + 1}-${f.t.toFixed(1)}s.jpg`, { type: "image/jpeg" }),
        kind: "image" as const,
        hash: f.hash,
      })),
      summary: {
        type: "video",
        frames: result.frames.length,
        scenes: result.shots,
        truncated: video.duration > VIDEO_WINDOW_SECONDS,
      },
    };
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    return null;
  } finally {
    worker.terminate();
    video.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

// ---------- entry ----------

export async function prepareMedia(
  file: File,
  kind: Modality,
  opts: { audioEnabled: boolean; onProgress: Progress; signal?: AbortSignal },
): Promise<Prepared> {
  if (kind === "image") return prepareImage(file);
  if (file.size > MAX_DECODE_BYTES) return { items: [{ file, kind }], summaries: [{ type: "fallback" }] };

  if (kind === "audio") {
    opts.onProgress("audio", 0);
    const a = await prepareAudio(file);
    if (!a) return { items: [{ file, kind }], summaries: [{ type: "fallback" }] };
    return { items: a.item ? [a.item] : [], summaries: [a.summary] };
  }

  // video
  const frames = await extractFrames(file, opts.onProgress, opts.signal);
  if (!frames) return { items: [{ file, kind }], summaries: [{ type: "fallback" }] };
  const out: Prepared = { items: [...frames.items], summaries: [frames.summary] };
  if (opts.audioEnabled) {
    opts.onProgress("audio", 0);
    const a = await prepareAudio(file); // null = silent track or undecodable: frames only
    if (a?.item) {
      out.items.push(a.item);
      out.summaries.push(a.summary);
    }
  }
  return out;
}
