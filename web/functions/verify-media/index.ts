// supabase/functions/verify-media/index.ts
//
// Provider-agnostic deepfake / synthetic-media verification proxy.
//
// v6 — correctness pass after the 28/09/26 quota outage.
//
//   FIXED — a provider result containing no model scores used to become score 0,
//     which verdictFor() read as "authentic" with decisiveness 1.0 and certainty
//     "high". An empty answer produced the most confident clean verdict the system
//     could emit. Missing scores now raise ProviderError, so the chain falls
//     through and the caller sees a refusal.
//
//   FIXED — the daily budget lived in a module-level variable inside an edge
//     isolate, so every cold start reset it, and it tracked only Sightengine's
//     500/day cap while the free plan ALSO enforces 2,000 per rolling 30 days.
//     Spend now goes to a Postgres ledger and both windows are enforced.
//     See detector_spend.sql — this file will not guard anything until that runs.
//
//   FIXED — api_user and api_secret travelled in a query string on the URL path.
//     Deno puts the full URL into fetch error messages, and the outer handler
//     returned err.message to the browser, so a network blip could have posted the
//     secret to a visitor. Every provider call is POST with form fields now, the
//     Vision key moved to a header, and nothing raw reaches the client.
//
//   FIXED — certainty was symmetric about 0.5, so a score of 0.02 returned
//     "authentic, high". These detectors flag far better than they clear, and the
//     96%-vs-0.1% transparent-background result is precisely a low score that
//     cannot be trusted. Certainty below 0.5 is now capped, and every clearing
//     verdict carries an explicit limitation.
//
//   FIXED — "Please try again later" was returned for a rolling 30-day cap, which
//     does not come back later. It comes back gradually, over thirty days.
//
//   FIXED — the URL-failure retry re-sent the media even when the first failure was
//     a quota error, spending a second doomed call. It now retries only for
//     fetch-side failures.
//
//   FIXED — video cost was overstated ~7x in a comment and in the user-facing
//     message. genai on video is ONE model; an image check is TWO (genai,deepfake).
//     A 60s clip at interval=2 samples ~30 frames, so ~30 operations against 2 for
//     an image: roughly fifteen image checks, not a hundred.
//
//   ADDED — transparent GIF detection, a larger header window for late PNG tRNS
//     chunks, { action: "health" } for an unattended daily check, and Reality
//     Defender held back as a reserve rather than serving public image traffic on
//     a 50-scan monthly allowance.
//
// ---------------------------------------------------------------------------
// v5 — pre-launch hardening: audio refused unless a real voice-clone model is
//      configured; per-IP rate limiting; posters never presented as the video
//      behind them; login-walled posts told apart from real failures; HEIC gets an
//      actionable error; { action: "capabilities" } so the UI stops advertising
//      what is not wired up.
// v4 — paste a PAGE, not just a file: read it, find the media, report WHICH item
//      was analysed plus the alternatives. Plus an SSRF guard.
// v3 — resolve redirects before calling the provider; decide media type from
//      Content-Type, never from the URL extension; browser-like UA.
// v2 — real file extensions on uploads; provider failures surfaced in attempts[];
//      mock off by default and stripped of any fabricated signal rows.
//
// Secrets (all read from the environment; none are ever echoed):
//   SIGHTENGINE_API_USER, SIGHTENGINE_API_SECRET
//   REALITY_DEFENDER_API_KEY                  (optional — voice-clone detection)
//   GOOGLE_VISION_API_KEY                     (optional — provenance lookup)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (injected by Supabase; used for the
//                                              spend ledger)
//
// Settings:
//   DETECTOR_DAILY_OPS=400            operations per UTC day        (free plan: 500)
//   DETECTOR_ROLLING_30D_OPS=1800     operations per rolling 30 days (free plan: 2000)
//   DETECTOR_ENABLE_VIDEO=true        video is off by default — it is the expensive one
//   DETECTOR_RD_IMAGE_FALLBACK=true   let Reality Defender serve public image traffic
//   DETECTOR_ALLOW_MOCK=true          offline rehearsal only
//   DETECTOR_DEBUG=true               put attempts[] in responses
//   DETECTOR_{IMAGE,VIDEO,AUDIO}_PROVIDER   force one provider
//   PROVENANCE_DAILY_BUDGET=30        Vision lookups per day
//
// Request:
//   multipart/form-data:  file=<blob> [kind] [provider] [mode=tile]
//   application/json:     { url, kind?, provider?, mediaUrl? }
//                         { action: "capabilities" | "health" | "provenance" | "proxy" }

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Modality = "image" | "video" | "audio";
type Verdict = "authentic" | "uncertain" | "suspect" | "manipulated" | "unavailable";
type Certainty = "none" | "low" | "moderate" | "high";
type ProviderName = "sightengine" | "realitydefender" | "mock";

interface Signal {
  key: string;
  label: string;
  score: number; // 0..1; exactly 0 means "informational, render as text not a bar"
}

/** One piece of media found on a page. */
interface Candidate {
  url: string;
  kind: Modality;
  /** Where on the page it came from: "og:image", "img", "video", … */
  source: string;
  rank: number;
  width?: number;
  height?: number;
  alt?: string;
}

export interface Caption {
  text: string;
  /** Where on the page it came from, shown to the user so they can judge it. */
  source: "figure caption" | "image description" | "page summary" | "page headline";
}

interface DetectionResult {
  modality: Modality;
  provider: ProviderName;
  model: string;
  score: number;
  verdict: Verdict;
  decisiveness: number;
  certainty: Certainty;
  signals: Signal[];
  requestId: string | null;
  latencyMs: number;
  simulated: boolean;
  attempts: string[];
  notes?: string;

  /**
   * What this result cannot establish, in the tool's own words. Always rendered.
   * A clearing verdict always carries at least one, because no detector here can
   * prove human origin — it can only fail to find a generation signature.
   */
  limitations: string[];

  /** Set when the input was a page rather than a media file. */
  sourcePage?: string | null;
  /** The exact media this verdict describes. ALWAYS show this to the user. */
  analysedUrl?: string | null;
  /** How it was chosen — "og:image", "img", "you picked it". */
  analysedVia?: string | null;
  /** Other media found on the same page, for a "check a different one" chooser. */
  alternatives?: Candidate[];
  /**
   * True when the analysed item is a preview image standing in for something else —
   * a video poster, or a video platform's og:image. The verdict describes the still,
   * NOT the video. The UI must say so.
   */
  analysedIsPoster?: boolean;
  /**
   * Set when the submitted link redirected to a DIFFERENT site. Expired and parked
   * domains get resold and repointed constantly, so the page analysed may have
   * nothing to do with the one the person meant. The UI must say so before the
   * verdict, not in a footnote.
   */
  redirectedTo?: string | null;
  /** The domain the person actually typed, when it differs from the one analysed. */
  requestedDomain?: string | null;
  /**
   * The words the page attached to this image, quoted exactly. A caption is a
   * claim, and a claim is answerable by the text checker even when the picture
   * itself is entirely real.
   */
  caption?: Caption | null;
}

class ProviderUnavailable extends Error {}
class ProviderError extends Error {}
/** A provider-side failure that downloading the bytes and retrying could fix. */
class ProviderFetchError extends ProviderError {}

// ---------------------------------------------------------------------------
// Redaction
//
// Every log line and every message that could reach a browser passes through
// here. Deno puts the full request URL into fetch error text, so without this an
// upstream network failure is a credential disclosure.
// ---------------------------------------------------------------------------

function secretValues(): string[] {
  return [
    Deno.env.get("SIGHTENGINE_API_SECRET"),
    Deno.env.get("SIGHTENGINE_API_USER"),
    Deno.env.get("REALITY_DEFENDER_API_KEY"),
    Deno.env.get("GOOGLE_VISION_API_KEY"),
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  ].filter((v): v is string => typeof v === "string" && v.length >= 8);
}

function redact(text: string): string {
  let out = String(text ?? "");
  for (const secret of secretValues()) out = out.split(secret).join("[redacted]");
  return out.replace(
    /((?:api_secret|api_user|api[-_]?key|access[-_]?token|token|key)=)[^&\s"'\\]+/gi,
    "$1[redacted]",
  );
}

function logInfo(message: string) {
  console.info(redact(message));
}
function logWarn(message: string) {
  console.warn(redact(message));
}
function logError(message: string, err?: unknown) {
  console.error(redact(message), err instanceof Error ? redact(err.message) : "");
}

// ---------------------------------------------------------------------------
// Limits and lookups
// ---------------------------------------------------------------------------

const MAX_BYTES: Record<Modality, number> = {
  image: 10 * 1024 * 1024,
  video: 25 * 1024 * 1024,
  audio: 15 * 1024 * 1024,
};

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_CANDIDATES = 12;
/** How many candidates to actually spend a detection call on before giving up. */
const MAX_CANDIDATE_ATTEMPTS = 2;
/** Header bytes sniffed for an alpha channel. Big enough for a late PNG tRNS chunk. */
const SNIFF_BYTES = 16384;

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp",
  "image/gif": "gif", "image/bmp": "bmp",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
  "audio/ogg": "ogg", "audio/flac": "flac", "audio/mp4": "m4a", "audio/webm": "webm",
};

const EXT_MODALITY: Record<string, Modality> = {
  jpg: "image", jpeg: "image", png: "image", webp: "image", gif: "image", bmp: "image",
  mp4: "video", webm: "video", mov: "video", m4v: "video", avi: "video",
  mp3: "audio", wav: "audio", ogg: "audio", opus: "audio", flac: "audio", m4a: "audio",
};

const DEFAULT_EXT: Record<Modality, string> = { image: "jpg", video: "mp4", audio: "mp3" };

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36";

/**
 * Approximate registrable domain (eTLD+1), used only to decide whether a redirect
 * left the site the user asked for. Handles the common two-part suffixes; it is a
 * heuristic, not a Public Suffix List lookup. Over-warning is the safe direction
 * here, so an imperfect match is acceptable.
 */
const TWO_PART_TLDS = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "co.jp", "or.jp", "com.au", "net.au", "org.au",
  "co.nz", "com.br", "com.cn", "com.tr", "co.in", "co.za", "com.mx", "com.sg", "co.kr",
]);

function registrableDomain(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, "").split(".");
  if (parts.length <= 2) return parts.join(".");
  const lastTwo = parts.slice(-2).join(".");
  return TWO_PART_TLDS.has(lastTwo) ? parts.slice(-3).join(".") : lastTwo;
}

/** Strip environment/hostname prefixes so staging.haus.com and haus.com collapse,
 *  while uk.wikipedia.org and ru.wikipedia.org remain distinct language editions. */
function stripEnvPrefix(host: string): string {
  return host.toLowerCase().replace(/^(www\.|staging\.|dev\.|test\.|preview\.|beta\.|m\.)/, "");
}

/** Pages where the og:image is a video thumbnail, never the video itself. */
const VIDEO_PLATFORMS = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|tiktok\.com|twitch\.tv)$/i;

/** Pages that serve a login wall to servers, so scraping yields branding, not content. */
const WALLED_PLATFORMS = /(^|\.)(x\.com|twitter\.com|instagram\.com|facebook\.com|threads\.net|linkedin\.com)$/i;

// ---------------------------------------------------------------------------
// What this deployment can actually do
// ---------------------------------------------------------------------------

const AUDIO_MESSAGE =
  "Voice checking isn't available yet. The audio model wired up here detects AI-generated music, not cloned speech — so answering would mean answering a different question than you asked.";

const VIDEO_MESSAGE =
  "Video checking is paused. One minute of video costs roughly fifteen times an image check against the free plan's allowance, so it's switched off while that plan is in use. Take a screenshot of the frame you want checked and upload that instead.";

// An alpha channel makes the detectors wildly unreliable: the same graphic scored
// 96% with a transparent background and 0.1% flattened onto white. Where the answer
// cannot be trusted the tool declines rather than guesses.
//
// NOTE FOR ANY WRITE-UP: this is a HEADER sniff, so it refuses every image that
// CARRIES an alpha channel, not every image that is actually transparent. Design
// tools export opaque RGBA constantly, so this refuses a superset of the failing
// class. That is a deliberate trade — decoding every image to check real
// transparency would cost bytes and latency — but it must be described as refusing
// the superset, not as refusing the failing class.
const TRANSPARENT_MESSAGE =
  "This image has a transparent background, and the detector is unreliable on those — the same picture on a solid background can score very differently. Save it with a white background and check again.";

/** True when the sniffed header bytes show an alpha channel. Unknown = false. */
function bytesHaveAlpha(bytes: Uint8Array): boolean {
  try {
    // PNG: 8-byte signature, then IHDR; colour type is at offset 25.
    if (
      bytes.length > 25 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    ) {
      const colourType = bytes[25];
      if (colourType === 4 || colourType === 6) return true;
      if (colourType === 3) {
        // Palette images carry transparency in a tRNS chunk, which can sit well
        // past the first few kilobytes — hence SNIFF_BYTES rather than 4 KB.
        for (let i = 0; i + 3 < bytes.length; i++) {
          if (bytes[i] === 0x74 && bytes[i + 1] === 0x52 && bytes[i + 2] === 0x4e && bytes[i + 3] === 0x53) {
            return true;
          }
        }
      }
      return false;
    }

    // WebP: "RIFF"...."WEBP" then a chunk header at offset 12.
    if (
      bytes.length > 24 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
      const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
      if (chunk === "VP8X") return (bytes[20] & 0x10) !== 0;
      if (chunk === "VP8L" && bytes.length > 25) {
        // VP8L: 0x2f signature, 14 bits width, 14 bits height, then alpha_is_used.
        if (bytes[20] !== 0x2f) return false;
        const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
        return ((bits >>> 28) & 1) === 1;
      }
      return false;
    }

    // GIF87a / GIF89a. The global colour table flag is bit 7 of byte 10; when a
    // table is present a transparent index is declared in a Graphic Control
    // Extension (0x21 0xF9) whose packed byte carries the transparency flag.
    if (
      bytes.length > 13 &&
      bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38
    ) {
      for (let i = 0; i + 3 < bytes.length; i++) {
        if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 0x04) {
          if ((bytes[i + 3] & 0x01) === 1) return true;
        }
      }
      return false;
    }

    // JPEG, BMP and everything else: no alpha channel.
    return false;
  } catch {
    return false;
  }
}

/** Read at most the first SNIFF_BYTES of a resolved image URL and sniff for alpha. */
async function urlHasAlpha(url: string): Promise<boolean> {
  try {
    const res = await safeFetch(url, {
      headers: { "User-Agent": UA, Accept: "*/*", Range: `bytes=0-${SNIFF_BYTES - 1}` },
      redirect: "follow",
    });
    if (!res.ok && res.status !== 206) {
      await res.body?.cancel().catch(() => {});
      return false;
    }
    const reader = res.body?.getReader();
    if (!reader) return false;
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < SNIFF_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.length;
    }
    await reader.cancel().catch(() => {});
    if (!chunks.length) return false;
    const head = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      head.set(c, offset);
      offset += c.length;
    }
    return bytesHaveAlpha(head);
  } catch {
    // A failed sniff must never block a check.
    return false;
  }
}

/** Payload for a transparency refusal. Logged without anything about the image. */
const transparentRefusalBody = () => {
  logInfo("[verify-media] refused: transparent image");
  return { ok: false, code: "TRANSPARENT_UNSUPPORTED", error: TRANSPARENT_MESSAGE };
};

// ---------------------------------------------------------------------------
// Spend ledger
//
// This used to be `let dayCount = 0` at module scope. That is a variable inside an
// edge isolate: every cold start reset it, so the "daily budget" was really a
// per-isolate budget with no ceiling on isolates per day. It also tracked only the
// 500/day cap, while the free plan ALSO enforces 2,000 per ROLLING 30 days — the
// one that actually ran out.
//
// Spend now goes to a Postgres table and both windows are enforced. Run
// detector_spend.sql before deploying, or this degrades to the conservative
// per-isolate cap below and says so in the logs.
// ---------------------------------------------------------------------------

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

/** Sightengine free plan: 500/day, 2,000 per rolling 30 days. Leave headroom. */
const DAILY_CAP = Number(Deno.env.get("DETECTOR_DAILY_OPS") ?? 400);
const ROLLING_CAP = Number(Deno.env.get("DETECTOR_ROLLING_30D_OPS") ?? 1800);
/** Used only when the ledger is unreachable — bounds the damage of a DB outage. */
const FALLBACK_ISOLATE_CAP = Number(Deno.env.get("DETECTOR_FALLBACK_ISOLATE_OPS") ?? 50);
const LEDGER_CACHE_MS = 30_000;

interface Usage {
  dayOps: number;
  rollingOps: number;
  readAt: number;
  degraded: boolean;
}

let usageCache: Usage | null = null;
/** Operations spent since the last successful ledger read, to blunt the cache window. */
let pendingOps = 0;
/** Only consulted when the ledger cannot be reached at all. */
let isolateOps = 0;

/**
 * Operations a call is expected to cost, used to decide BEFORE spending.
 * Sightengine bills one operation per model per image, and per model per sampled
 * frame for video. SE_MODELS is the source of truth; these mirror it.
 */
function estimateOps(modality: Modality, tile = false): number {
  if (modality === "image") return tile ? 1 : 2; // genai,deepfake
  if (modality === "audio") return 1; // ai_music
  return 30; // ~60s of video at interval=2, one model. Conservative on purpose.
}

async function readUsage(): Promise<Usage> {
  if (usageCache && Date.now() - usageCache.readAt < LEDGER_CACHE_MS) return usageCache;
  if (!SUPABASE_URL || !SERVICE_KEY) {
    usageCache = { dayOps: 0, rollingOps: 0, readAt: Date.now(), degraded: true };
    return usageCache;
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/detector_usage`, {
      method: "POST",
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    if (!res.ok) throw new Error(`ledger read failed (HTTP ${res.status})`);
    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : rows;
    usageCache = {
      dayOps: Number(row?.day_ops ?? 0),
      rollingOps: Number(row?.rolling_ops ?? 0),
      readAt: Date.now(),
      degraded: false,
    };
    pendingOps = 0;
    return usageCache;
  } catch (err) {
    logWarn(`[verify-media] spend ledger unreachable, falling back to a ${FALLBACK_ISOLATE_CAP}-operation per-isolate cap: ${(err as Error).message}`);
    usageCache = { dayOps: 0, rollingOps: 0, readAt: Date.now(), degraded: true };
    return usageCache;
  }
}

type BudgetVerdict =
  | { ok: true; dayOps: number; rollingOps: number; degraded: boolean }
  | { ok: false; status: number; code: string; error: string };

async function checkBudget(expectedOps: number): Promise<BudgetVerdict> {
  const u = await readUsage();

  if (u.degraded) {
    if (isolateOps + expectedOps > FALLBACK_ISOLATE_CAP) {
      return {
        ok: false,
        status: 503,
        code: "BUDGET_UNKNOWN",
        error:
          "Checking is paused because we cannot confirm how much of the detection allowance is left. This is our problem, not yours — please try again shortly.",
      };
    }
    return { ok: true, dayOps: 0, rollingOps: 0, degraded: true };
  }

  const day = u.dayOps + pendingOps;
  const rolling = u.rollingOps + pendingOps;

  if (rolling + expectedOps > ROLLING_CAP) {
    return {
      ok: false,
      status: 429,
      code: "ROLLING_BUDGET",
      error:
        "This checker has used up its 30-day detection allowance. It does not reset on a fixed date — capacity returns gradually as older checks age out of the window.",
    };
  }
  if (day + expectedOps > DAILY_CAP) {
    return {
      ok: false,
      status: 429,
      code: "DAILY_BUDGET",
      error: "This checker has used up today's detection allowance. It resets tomorrow.",
    };
  }
  return { ok: true, dayOps: day, rollingOps: rolling, degraded: false };
}

/** Called after every provider answer, with the operations it says it consumed. */
function recordSpend(provider: ProviderName, modality: Modality, operations: number) {
  const ops = Math.max(1, Math.round(operations));
  pendingOps += ops;
  isolateOps += ops;
  if (!SUPABASE_URL || !SERVICE_KEY) return;

  const write = fetch(`${SUPABASE_URL}/rest/v1/detector_spend`, {
    method: "POST",
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify([{ provider, modality, operations: ops }]),
  })
    .then((res) => {
      if (!res.ok) logWarn(`[verify-media] spend ledger write failed (HTTP ${res.status})`);
    })
    .catch((err) => logWarn(`[verify-media] spend ledger write failed: ${(err as Error).message}`));

  // Let the write finish after the response has been sent, where the runtime allows it.
  const rt = (globalThis as Record<string, unknown>).EdgeRuntime as
    | { waitUntil?: (p: Promise<unknown>) => void }
    | undefined;
  rt?.waitUntil?.(write);
}

// ---------------------------------------------------------------------------
// Observation ledger — one row per media check, in the same table as claim
// checks so the corpus has one country view instead of two.
//
// NOTHING about the media is written: no URL, no filename, no dimensions, no
// hash. Country, what kind of check it was, and what came back.
// ---------------------------------------------------------------------------

interface CheckContext {
  req: Request;
  source?: string | null;
  partnerId?: string | null;
  campaignTag?: string | null;
  isTest?: boolean;
}

function recordCheck(
  ctx: CheckContext,
  modality: Modality,
  outcome: {
    resultType: string;
    refused: boolean;
    refusalReason?: string | null;
    model?: string | null;
  },
) {
  if (!SUPABASE_URL || !SERVICE_KEY) return;
  const write = fetch(`${SUPABASE_URL}/rest/v1/user_checks`, {
    method: "POST",
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify([{
      check_type: modality,
      country_code: ctx.req.headers.get("cf-ipcountry") || null,
      source: ctx.source || "web",
      partner_id: ctx.partnerId || null,
      campaign_tag: ctx.campaignTag || null,
      result_type: outcome.resultType,
      refused: outcome.refused,
      refusal_reason: outcome.refusalReason ?? null,
      model_used: outcome.model ?? null,
      is_test: ctx.isTest === true,
    }]),
  })
    .then((r) => { if (!r.ok) logWarn(`[verify-media] check ledger write failed (HTTP ${r.status})`); })
    .catch((e) => logWarn(`[verify-media] check ledger write failed: ${(e as Error).message}`));

  const rt = (globalThis as Record<string, unknown>).EdgeRuntime as
    | { waitUntil?: (p: Promise<unknown>) => void } | undefined;
  rt?.waitUntil?.(write);
}

// ---------------------------------------------------------------------------
// Provenance — where else has this image appeared?
//
// Detection answers "was this generated". It cannot touch the commonest form of
// visual misinformation: a real photograph carried into a story it has nothing to
// do with. Google Cloud Vision's WEB_DETECTION answers a different and more useful
// question — which pages already carry this exact picture.
//
// Two limits are structural and the interface must respect both:
//
//   NO DATES. The API returns pages, never when an image first appeared. "Also
//   appears on" is the only honest phrasing; "first published in 2015" is not
//   available and must never be implied.
//
//   NO JUDGEMENT. A list of pages is a lead. Deciding what it means — an agency
//   photo legitimately reused, or a 2015 flood relabelled as this week's — is
//   reading a person has to do.
// ---------------------------------------------------------------------------

const VISION_ENDPOINT = "https://vision.googleapis.com/v1/images:annotate";
const PROVENANCE_DAILY_BUDGET = Number(Deno.env.get("PROVENANCE_DAILY_BUDGET") ?? 30);

let provenanceDay = new Date().toISOString().slice(0, 10);
let provenanceCount = 0;

export interface ProvenancePage {
  url: string;
  title: string | null;
  host: string;
  /** "exact" when Google reported a full image match; "similar" otherwise. */
  match: "exact" | "similar";
}

export interface ProvenanceResult {
  pages: ProvenancePage[];
  /** Google's own description of what the picture shows. Free — same response. */
  labels: string[];
}

function provenanceBudgetAvailable(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== provenanceDay) {
    provenanceDay = today;
    provenanceCount = 0;
  }
  return provenanceCount < PROVENANCE_DAILY_BUDGET;
}

/** Vision requests are capped well below the API limit; a bigger upload is not worth it. */
const VISION_MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** btoa on a whole image blows the call stack; encode in chunks. */
function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function callVision(key: string, image: Record<string, unknown>) {
  // The key goes in a header, never a query string: fetch failures quote the URL.
  const res = await fetch(VISION_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
    body: JSON.stringify({
      requests: [{ image, features: [{ type: "WEB_DETECTION", maxResults: 15 }] }],
    }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new ProviderError(`Vision web detection failed (HTTP ${res.status})`);
  return json;
}

async function findMatchingPages(imageUrl: string): Promise<ProvenanceResult> {
  const key = Deno.env.get("GOOGLE_VISION_API_KEY");
  if (!key) throw new ProviderUnavailable("Google Vision key not set");
  if (!provenanceBudgetAvailable()) {
    throw new ProviderUnavailable("Daily allowance for image provenance is spent");
  }

  provenanceCount++;
  let json = await callVision(key, { source: { imageUri: imageUrl } });
  let err = json?.responses?.[0]?.error;

  // Plenty of hosts — Wikimedia among them — refuse Google's fetcher, so asking it
  // to collect the image itself fails with "not allowed to access the URL". When
  // that happens we download the image and send the bytes instead.
  //
  // This is a real change in what leaves the service: the first attempt discloses
  // only an address, the retry sends the picture itself. The interface copy must
  // say so, and does.
  let path: "url" | "bytes" = "url";

  if (err && /not allowed to access|cannot be (fetched|opened)|403|404/i.test(String(err.message))) {
    const fetched = await fetchRemote(imageUrl);
    if (fetched.blob.size > VISION_MAX_UPLOAD_BYTES) {
      throw new ProviderError("Image too large to send for provenance lookup");
    }
    const bytes = new Uint8Array(await fetched.blob.arrayBuffer());
    json = await callVision(key, { content: toBase64(bytes) });
    err = json?.responses?.[0]?.error;
    path = "bytes";
  }

  // Log the path on EVERY lookup, not only on failure. Without this, a successful
  // fallback is silent, so an absent log line cannot distinguish "we only sent the
  // address" from "we sent the picture and it worked". That distinction is the
  // whole basis of what the interface tells people, so it has to be answerable
  // from the logs rather than inferred from silence.
  logInfo(`[verify-media] provenance: path=${path} host=${(() => {
    try {
      return new URL(imageUrl).hostname;
    } catch {
      return "unknown";
    }
  })()}`);

  if (err) throw new ProviderError(`Vision: ${err.message ?? "unknown error"}`);

  const web = json?.responses?.[0]?.webDetection ?? {};

  // What Google thinks the picture depicts, and the entities it recognises. Both
  // arrive in the response we have already paid for. Descriptive only — this says
  // what is in the frame, never whether the page's account of it is honest.
  const labels: string[] = [
    ...(web.bestGuessLabels ?? []).map((l: { label?: string }) => l?.label),
    ...(web.webEntities ?? [])
      .filter((e: { score?: number }) => (e?.score ?? 0) >= 0.5)
      .map((e: { description?: string }) => e?.description),
  ]
    .filter((s: unknown): s is string => typeof s === "string" && s.trim().length > 0)
    .map((s) => s.trim())
    .slice(0, 8);

  const raw: Array<{
    url?: string;
    pageTitle?: string;
    fullMatchingImages?: unknown[];
    partialMatchingImages?: unknown[];
  }> = web.pagesWithMatchingImages ?? [];

  // Google returns exact copies and lookalikes in the same list. Which one an
  // entry is decides what the reader can truthfully be told, so it is recorded
  // and exact matches are ordered first.
  const candidates: ProvenancePage[] = [];
  for (const p of raw) {
    if (!p?.url) continue;
    let host: string;
    try {
      host = new URL(p.url).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    const title = (p.pageTitle ?? "").replace(/\s+/g, " ").trim();
    const match: "exact" | "similar" =
      Array.isArray(p.fullMatchingImages) && p.fullMatchingImages.length > 0 ? "exact" : "similar";
    candidates.push({ url: p.url, title: title ? title.slice(0, 140) : null, host, match });
  }

  // One entry per site. Ten links from the same aggregator tell a reader nothing;
  // ten different publications is the signal worth seeing.
  const ordered = [
    ...candidates.filter((c) => c.match === "exact"),
    ...candidates.filter((c) => c.match === "similar"),
  ];
  const seen = new Set<string>();
  const pages: ProvenancePage[] = [];
  for (const c of ordered) {
    const key2 = stripEnvPrefix(c.host);
    if (seen.has(key2)) continue;
    seen.add(key2);
    pages.push(c);
    if (pages.length >= 8) break;
  }
  return { pages, labels };
}

// ---------------------------------------------------------------------------
// Capabilities
// ---------------------------------------------------------------------------

function capabilities() {
  const sightengine = Boolean(
    Deno.env.get("SIGHTENGINE_API_USER") && Deno.env.get("SIGHTENGINE_API_SECRET"),
  );
  const realityDefender = Boolean(Deno.env.get("REALITY_DEFENDER_API_KEY"));
  const videoEnabled = Deno.env.get("DETECTOR_ENABLE_VIDEO") === "true";
  const rdServesImages = realityDefender && Deno.env.get("DETECTOR_RD_IMAGE_FALLBACK") === "true";
  return {
    image: sightengine || rdServesImages,
    video: sightengine && videoEnabled,
    audio: realityDefender, // deliberately NOT sightengine — see AUDIO_MESSAGE
    providers: { sightengine, realityDefender, rdServesImages },
    provenance: Boolean(Deno.env.get("GOOGLE_VISION_API_KEY")),
    audioNote: realityDefender
      ? null
      : "Voice-clone detection needs a Reality Defender key. Sightengine's free plan only detects AI-generated music, which is not what people upload audio to check.",
    videoNote: videoEnabled
      ? null
      : "Video is paused to protect the detection allowance (DETECTOR_ENABLE_VIDEO=true re-enables it).",
  };
}

// ---------------------------------------------------------------------------
// Per-caller rate limiting
//
// In-memory, so it lives per edge isolate and a busy deployment allows
// proportionally more. It stops casual abuse and runaway loops, not a determined
// attacker — the Supabase anon key ships in the browser bundle, so this endpoint is
// effectively public. The spend ledger above is the thing that actually protects
// the allowance; this only smooths the shape of the traffic.
// ---------------------------------------------------------------------------

const PER_MINUTE = 10;
const PER_HOUR = 60;

/** Internal diagnostics are for logs, not for visitors. Off unless explicitly enabled. */
const DEBUG = Deno.env.get("DETECTOR_DEBUG") === "true";

const hits = new Map<string, number[]>();

/**
 * x-forwarded-for is a list the client can prepend to. The entry appended by the
 * trusted edge in front of this function is the LAST one, so that is the one used.
 * If your deployment sits behind an extra proxy, adjust here — not at the call site.
 */
function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for") ?? "";
  const parts = fwd.split(",").map((p) => p.trim()).filter(Boolean);
  return parts[parts.length - 1] || req.headers.get("cf-connecting-ip") || "unknown";
}

type LimitVerdict = { ok: true } | { ok: false; status: number; code: string; error: string };

function checkRateLimit(req: Request): LimitVerdict {
  const now = Date.now();
  const key = clientKey(req);
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 3_600_000);

  if (recent.filter((t) => now - t < 60_000).length >= PER_MINUTE) {
    return { ok: false, status: 429, code: "RATE_LIMITED", error: "Too many checks in a row. Wait a minute and try again." };
  }
  if (recent.length >= PER_HOUR) {
    return { ok: false, status: 429, code: "RATE_LIMITED", error: "Hourly limit reached. Try again later." };
  }

  recent.push(now);
  hits.set(key, recent);

  // Keep the map from growing without bound on a long-lived isolate.
  if (hits.size > 5000) {
    for (const [k, v] of hits) {
      if (!v.some((t) => now - t < 3_600_000)) hits.delete(k);
    }
  }
  return { ok: true };
}

/**
 * Turn a provider's internal complaint into something the person can act on.
 * HEIC matters most: it is the iPhone default, so it is many users' first upload.
 */
function humaniseProviderError(message: string, filename: string): string | null {
  const heic = /\.(heic|heif)$/i.test(filename);
  if (heic) {
    return "iPhone HEIC photos aren't supported yet. In Photos, use Share → Options → Most Compatible to export a JPEG, or take a screenshot of the image and upload that.";
  }
  // Checked BEFORE the generic quota branch: a rolling window does not come back
  // "later today", and saying so is how a month-long outage went unnoticed.
  if (/30[- ]?day|rolling/i.test(message) && /usage|limit|quota/i.test(message)) {
    return "This checker has used up its 30-day detection allowance. It does not reset on a fixed date — capacity returns gradually as older checks age out of the window.";
  }
  if (/daily usage limit|daily limit/i.test(message)) {
    return "This checker has used up today's detection allowance. It resets tomorrow.";
  }
  if (/usage limit|out of operations|quota/i.test(message)) {
    return "This checker has reached its detection limit and cannot check anything right now.";
  }
  if (/auth|api_user|api_secret|401|403/i.test(message)) {
    return "The detection service rejected our credentials. This is our problem, not yours — please try again later.";
  }
  if (/no model scores|no frames/i.test(message)) {
    return "The detector answered but returned no result for this file, so there is nothing we can honestly report. Please try a different image.";
  }
  if (/media|format|not recognised|not recognized|decode/i.test(message)) {
    return "That file format could not be read. Try a JPEG, PNG or MP4.";
  }
  return null;
}

function inferModality(name: string | undefined, mime: string | undefined): Modality {
  if (mime?.startsWith("image/")) return "image";
  if (mime?.startsWith("video/")) return "video";
  if (mime?.startsWith("audio/")) return "audio";
  const ext = (name ?? "").split(".").pop()?.toLowerCase() ?? "";
  return EXT_MODALITY[ext] ?? "image";
}

/** Sightengine rejects multipart parts whose filename has no usable extension. */
function ensureExtension(filename: string, mime: string, modality: Modality): string {
  const base = (filename.split("/").pop() || "media").split("?")[0];
  const current = base.includes(".") ? base.split(".").pop()!.toLowerCase() : "";
  if (current && EXT_MODALITY[current]) return base;
  const ext = MIME_EXT[mime.split(";")[0].trim().toLowerCase()] ?? DEFAULT_EXT[modality];
  const stem = base.replace(/\.[^.]*$/, "") || "media";
  return `${stem}.${ext}`;
}

/**
 * This endpoint fetches URLs on a caller's behalf, so it must not be usable as a
 * probe into private networks.
 */
function assertPublicUrl(raw: string): URL {
  const u = new URL(raw);
  if (!/^https?:$/.test(u.protocol)) throw new Error("Only http(s) URLs are accepted");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const blocked =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "::1" ||
    host === "0.0.0.0" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host) ||
    /^fe80:/i.test(host);
  if (blocked) throw new Error("That address is not reachable from this service");
  return u;
}


function isPrivateIp(ip: string): boolean {
  const h = ip.toLowerCase().replace(/^\[|\]$/g, "").replace(/^::ffff:/, "");
  return h === "::1" || h === "::" || /^0\./.test(h) || /^127\./.test(h) || /^10\./.test(h) ||
    /^192\.168\./.test(h) || /^169\.254\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) ||
    /^f[cd][0-9a-f]{2}:/i.test(h) || /^fe80:/i.test(h);
}

/** Validate host name and every address it resolves to. */
async function assertPublicResolved(raw: string): Promise<URL> {
  const u = assertPublicUrl(raw);
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^[\d.]+$/.test(host) || host.includes(":")) {
    if (isPrivateIp(host)) throw new Error("That address is not reachable from this service");
    return u;
  }
  const addrs: string[] = [];
  for (const t of ["A", "AAAA"] as const) {
    try { addrs.push(...(await Deno.resolveDns(host, t))); } catch { /* none */ }
  }
  if (addrs.some(isPrivateIp)) throw new Error("That address is not reachable from this service");
  return u;
}

/** fetch that re-validates every redirect hop against private networks. */
async function safeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let current = url;
  for (let hop = 0; hop < 6; hop++) {
    await assertPublicResolved(current);
    const res = await fetch(current, { ...init, redirect: "manual" });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      await res.body?.cancel().catch(() => {});
      current = new URL(loc, current).toString();
      continue;
    }
    Object.defineProperty(res, "url", { value: current });
    return res;
  }
  throw new Error("Too many redirects");
}

// ---------------------------------------------------------------------------
// Scoring — thresholds live here and nowhere else
// ---------------------------------------------------------------------------

const CERTAINTY_LEVELS = ["none", "low", "moderate", "high"] as const;

function verdictFor(score: number): Verdict {
  if (score >= 0.85) return "manipulated";
  if (score >= 0.5) return "suspect";
  if (score >= 0.25) return "uncertain";
  return "authentic";
}

function decisivenessFor(score: number): number {
  return Math.min(1, Math.abs(score - 0.5) * 2);
}

/**
 * Certainty is NOT symmetric about 0.5, and this is the whole argument of the tool.
 *
 * A high score means a generation signature was found, which is real evidence. A
 * low score means no signature was found, which is much weaker: the same graphic
 * scored 96% on a transparent background and 0.1% flattened onto white, and 0.1%
 * was the reading that looked confident. So clearing verdicts are capped at
 * "moderate" however decisive the number looks.
 */
function certaintyFor(score: number, modality: Modality, provider: ProviderName): Certainty {
  if (provider === "mock") return "none";
  const d = decisivenessFor(score);
  let raw = d >= 0.9 ? 3 : d >= 0.6 ? 2 : 1;
  if (modality !== "image") raw -= 1; // sampled frames / music model are weaker evidence
  if (score < 0.5) raw = Math.min(raw, 2); // absence of evidence is not evidence of absence
  return CERTAINTY_LEVELS[Math.max(1, Math.min(3, raw))];
}

/** What this result cannot establish. A clearing verdict always carries one. */
function limitationsFor(score: number, modality: Modality, provider: ProviderName): string[] {
  const out: string[] = [];
  if (provider === "mock") {
    out.push("No detection model ran. This number is a hash, not a measurement.");
    return out;
  }
  if (score < 0.5) {
    out.push(
      "No sign of AI generation was found. That is not the same as proof the media is real — these detectors are far better at flagging generated media than at clearing genuine media.",
    );
  }
  out.push(
    "Detection cannot tell you whether the words around this media are true. A real photograph with a false caption will pass every check here.",
  );
  if (modality === "video") {
    out.push("Only sampled frames were examined, not every frame of the clip.");
  }
  if (modality === "audio") {
    out.push("The audio model detects AI-generated music, not cloned speech.");
  }
  return out;
}

function finalise(
  partial: Omit<
    DetectionResult,
    "verdict" | "decisiveness" | "certainty" | "latencyMs" | "attempts" | "limitations"
  >,
  startedAt: number,
  attempts: string[],
): DetectionResult {
  const score = Math.max(0, Math.min(1, partial.score));
  return {
    ...partial,
    score,
    verdict: partial.simulated ? "unavailable" : verdictFor(score),
    decisiveness: decisivenessFor(score),
    certainty: certaintyFor(score, partial.modality, partial.provider),
    limitations: limitationsFor(score, partial.modality, partial.provider),
    latencyMs: Math.round(performance.now() - startedAt),
    attempts,
  };
}

// ---------------------------------------------------------------------------
// Page scraping — find the media a person actually meant
// ---------------------------------------------------------------------------

/** Icons, sprites and tracking pixels are never what the user pasted a page for. */
const JUNK = /favicon|sprite|logo|icon|avatar|badge|placeholder|spacer|pixel|tracking|1x1|blank/i;

function absolutise(raw: string, base: string): string | null {
  try {
    const u = new URL(raw.trim(), base);
    if (!/^https?:$/.test(u.protocol)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** srcset="a.jpg 400w, b.jpg 1200w" → the largest entry. */
function largestFromSrcset(srcset: string): string | null {
  const entries = srcset
    .split(",")
    .map((part) => part.trim().split(/\s+/))
    .map(([url, size]) => ({ url, w: Number((size ?? "").replace(/[^\d]/g, "")) || 0 }))
    .filter((e) => e.url);
  if (!entries.length) return null;
  entries.sort((a, b) => b.w - a.w);
  return entries[0].url;
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z0-9_:.-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s">]+))/g)) {
    out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? "";
  }
  return out;
}

function kindFromUrl(url: string): Modality {
  const path = url.split("?")[0].toLowerCase();
  const ext = path.split(".").pop() ?? "";
  return EXT_MODALITY[ext] ?? "image";
}

/**
 * Rank the media on a page by how likely it is to be the thing the person meant.
 * Publisher-declared social preview images win, because that is the page saying
 * "this is my main picture". Everything else is ranked by evidence of size.
 */
function extractCandidates(html: string, pageUrl: string): Candidate[] {
  const found = new Map<string, Candidate>();

  const add = (
    rawUrl: string | undefined | null,
    kind: Modality,
    source: string,
    rank: number,
    extra: Partial<Candidate> = {},
  ) => {
    if (!rawUrl) return;
    if (/^data:/i.test(rawUrl)) return;
    const abs = absolutise(rawUrl, pageUrl);
    if (!abs) return;
    if (/\.svg(\?|$)/i.test(abs)) return;

    // A video/audio candidate with no media extension is almost always an embed or
    // watch page rather than a file — YouTube's og:video is /embed/<id>. Offering it
    // gives the user a choice that can only fail, so drop it here.
    if (kind !== "image") {
      const ext = abs.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
      if (!EXT_MODALITY[ext]) return;
    }
    const penalty = JUNK.test(abs) || JUNK.test(String(extra.alt ?? "")) ? 40 : 0;
    const existing = found.get(abs);
    const candidate: Candidate = { url: abs, kind, source, rank: rank - penalty, ...extra };
    if (!existing || candidate.rank > existing.rank) found.set(abs, candidate);
  };

  // 1. Publisher-declared preview media — the strongest signal a page can give.
  for (const tag of html.matchAll(/<meta\s+[^>]*>/gi)) {
    const a = attrs(tag[0]);
    const key = (a.property ?? a.name ?? "").toLowerCase();
    const content = a.content;
    if (!content) continue;
    if (key === "og:image" || key === "og:image:secure_url") add(content, "image", "og:image", 100);
    else if (key === "twitter:image" || key === "twitter:image:src") add(content, "image", "twitter:image", 95);
    else if (key === "og:video" || key === "og:video:url") add(content, "video", "og:video", 92);
    else if (key === "og:audio") add(content, "audio", "og:audio", 88);
  }

  for (const tag of html.matchAll(/<link\s+[^>]*>/gi)) {
    const a = attrs(tag[0]);
    if ((a.rel ?? "").toLowerCase() === "image_src") add(a.href, "image", "link:image_src", 90);
  }

  // 2. Real media elements.
  for (const tag of html.matchAll(/<video\s+[^>]*>/gi)) {
    const a = attrs(tag[0]);
    add(a.src, "video", "video", 80);
    if (a.poster) add(a.poster, "image", "video poster", 60);
  }
  for (const tag of html.matchAll(/<audio\s+[^>]*>/gi)) {
    add(attrs(tag[0]).src, "audio", "audio", 78);
  }
  for (const tag of html.matchAll(/<source\s+[^>]*>/gi)) {
    const a = attrs(tag[0]);
    const type = (a.type ?? "").toLowerCase();
    const url = a.src ?? (a.srcset ? largestFromSrcset(a.srcset) : null);
    if (!url) continue;
    const kind: Modality = type.startsWith("video/")
      ? "video"
      : type.startsWith("audio/")
      ? "audio"
      : kindFromUrl(url);
    add(url, kind, "source", 74);
  }

  // 3. Images, ranked by whatever evidence of size the markup gives us.
  for (const tag of html.matchAll(/<img\s+[^>]*>/gi)) {
    const a = attrs(tag[0]);
    // Prefer the largest srcset entry: detection is more reliable on more pixels,
    // and a thumbnail is the version most likely to have lost the traces.
    const url =
      (a.srcset ? largestFromSrcset(a.srcset) : null) ??
      (a["data-srcset"] ? largestFromSrcset(a["data-srcset"]) : null) ??
      a.src ??
      a["data-src"] ??
      a["data-original"] ??
      a["data-lazy-src"];
    if (!url) continue;
    const width = Number(a.width) || undefined;
    const height = Number(a.height) || undefined;
    const area = (width ?? 0) * (height ?? 0);
    // Declared area is a weak but real signal; unknown size sits mid-table.
    const sizeRank = area ? Math.min(30, Math.log2(area + 1) * 2) : 12;
    if (width && height && (width < 64 || height < 64)) continue; // icons and pixels
    add(url, "image", "img", 40 + sizeRank, { width, height, alt: a.alt });
  }

  return [...found.values()].sort((a, b) => b.rank - a.rank).slice(0, MAX_CANDIDATES);
}

// ---------------------------------------------------------------------------
// Caption extraction
//
// Detection answers how an image was made. It cannot answer whether the words
// around it are true — and a genuine photograph presented with a false caption is
// the commonest form of visual misinformation there is. The caption, however, is a
// claim, and ClimaVAR already reviews claims.
//
// Only ever the page's own words, quoted exactly, with a note of where they came
// from. Nothing is summarised, paraphrased or inferred: a caption we invented would
// be put to the claim checker as though the publisher had written it.
// ---------------------------------------------------------------------------

const CAPTION_MIN_CHARS = 25;
const CAPTION_MAX_CHARS = 300; // the claim checker's own limit

/** Site furniture that is never a caption, however well it matches. */
const CAPTION_JUNK =
  /^(advertisement|sponsored|share|read more|subscribe|sign in|log in|menu|search|image|photo|picture|loading)\b/i;

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, "&"); // last, so &amp;lt; does not become <
}

function cleanText(raw: string): string {
  // Tags are removed, never replaced by a space: an inline <a> inside a caption
  // must not become "Morpeth , England". Only block-level tags, which a browser
  // would render as a break, contribute whitespace.
  const stripped = raw
    .replace(/<(?:br|p|div|li|tr|td|h[1-6]|figcaption)\b[^>]*>/gi, " ")
    .replace(/<\/(?:p|div|li|tr|td|h[1-6]|figcaption)\s*>/gi, " ")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(stripped).replace(/\s+/g, " ").trim();
}

function usableCaption(text: string): boolean {
  if (text.length < CAPTION_MIN_CHARS) return false;
  if (!/\s/.test(text)) return false; // a single word is a label, not a claim
  return !CAPTION_JUNK.test(text);
}

/**
 * Find the words a page attached to one particular image, best source first.
 * A figure caption is written about that image specifically; a page summary is
 * about the page, so it is weaker evidence and ranked accordingly.
 */
function extractCaption(html: string, imageUrl: string, pageUrl: string): Caption | null {
  const tail = imageUrl.split("/").pop()?.split("?")[0] ?? "";

  // 1. A <figcaption> in the same <figure> as this image.
  if (tail) {
    for (const fig of html.matchAll(/<figure[^>]*>([\s\S]{0,4000}?)<\/figure>/gi)) {
      const block = fig[1];
      if (!block.includes(tail)) continue;
      const cap = /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i.exec(block);
      if (cap) {
        const text = cleanText(cap[1]).slice(0, CAPTION_MAX_CHARS);
        if (usableCaption(text)) return { text, source: "figure caption" };
      }
    }
  }

  // 2. The alt text on the image itself — written to describe that image.
  if (tail) {
    for (const tag of html.matchAll(/<img\s+[^>]*>/gi)) {
      if (!tag[0].includes(tail)) continue;
      const alt = attrs(tag[0]).alt;
      if (alt) {
        const text = cleanText(alt).slice(0, CAPTION_MAX_CHARS);
        if (usableCaption(text)) return { text, source: "image description" };
      }
    }
  }

  // 3. The page's own summary, then its headline. Both describe the page rather
  //    than the image, so they are offered last and labelled as such.
  const meta: Record<string, string> = {};
  for (const tag of html.matchAll(/<meta\s+[^>]*>/gi)) {
    const a = attrs(tag[0]);
    const key = (a.property ?? a.name ?? "").toLowerCase();
    if (key && a.content) meta[key] = a.content;
  }

  const summary = cleanText(meta["og:description"] ?? meta["description"] ?? "").slice(0, CAPTION_MAX_CHARS);
  if (usableCaption(summary)) return { text: summary, source: "page summary" };

  const headline = cleanText(
    meta["og:title"] ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "",
  ).slice(0, CAPTION_MAX_CHARS);
  if (usableCaption(headline)) {
    // A bare site name is not a claim about anything.
    try {
      const host = new URL(pageUrl).hostname.replace(/^www\./, "");
      if (headline.toLowerCase() === host.toLowerCase()) return null;
    } catch {
      /* keep it */
    }
    return { text: headline, source: "page headline" };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Network helpers
// ---------------------------------------------------------------------------

interface Resolved {
  url: string;
  mime: string;
  unreachable: boolean;
}

/**
 * Follow redirects and read Content-Type without downloading the body.
 * Deliberately does not judge a URL by its file extension, and does not fail the
 * request when the server is unfriendly — the provider's own fetcher may succeed.
 */
async function resolveMedia(url: string): Promise<Resolved> {
  assertPublicUrl(url);
  for (const method of ["HEAD", "GET"] as const) {
    try {
      const headers: Record<string, string> = { "User-Agent": UA, Accept: "*/*" };
      if (method === "GET") headers.Range = "bytes=0-0";
      const res = await safeFetch(url, { method, headers });
      if (method === "GET") await res.body?.cancel().catch(() => {});
      if (!res.ok && res.status !== 206) {
        if (method === "HEAD") continue; // plenty of servers simply don't do HEAD
        return { url: res.url || url, mime: "", unreachable: true };
      }
      return {
        url: res.url || url,
        mime: (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase(),
        unreachable: false,
      };
    } catch {
      // try the next method, then give up quietly
    }
  }
  return { url, mime: "", unreachable: true };
}

async function fetchHtml(url: string): Promise<string> {
  assertPublicUrl(url);
  const res = await safeFetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,*/*" },
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`Could not read that page (HTTP ${res.status})`);
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_HTML_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.length;
  }
  await reader.cancel().catch(() => {});
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

async function fetchRemote(url: string): Promise<{ blob: Blob; filename: string }> {
  const parsed = assertPublicUrl(url);
  const res = await safeFetch(url, { headers: { "User-Agent": UA, Accept: "*/*" } });
  if (!res.ok) throw new Error(`Could not fetch media (HTTP ${res.status})`);
  const blob = await res.blob();
  const filename =
    new URL(res.url || url).pathname.split("/").filter(Boolean).pop() ||
    parsed.hostname.replace(/\W+/g, "-");
  return { blob, filename };
}

// ---------------------------------------------------------------------------
// Provider: Sightengine
// ---------------------------------------------------------------------------

const SE_MODELS: Record<Modality, string> = {
  image: "genai,deepfake", // TWO operations per image
  video: "genai", // ONE operation per sampled frame
  audio: "ai_music", // ai_speech is gated to enterprise accounts
};

/**
 * Region probing runs one model, not two. Nine tiles at two models each would cost
 * eighteen operations on top of the whole-image check; at one model it is nine.
 */
const SE_TILE_MODEL = "genai";

interface Input {
  blob: Blob | null;
  filename: string;
  sourceUrl: string | null;
  /** True for a cropped region being probed on its own — cheaper, single model. */
  tile?: boolean;
}

async function sightengine(
  input: Input,
  modality: Modality,
  startedAt: number,
  attempts: string[],
): Promise<DetectionResult> {
  const user = Deno.env.get("SIGHTENGINE_API_USER");
  const secret = Deno.env.get("SIGHTENGINE_API_SECRET");
  if (!user || !secret) throw new ProviderUnavailable("Sightengine credentials not set");

  const endpoint =
    modality === "image"
      ? "https://api.sightengine.com/1.0/check.json"
      : modality === "video"
      ? "https://api.sightengine.com/1.0/video/check-sync.json"
      : "https://api.sightengine.com/1.0/audio/check.json";

  const model = input.tile ? SE_TILE_MODEL : SE_MODELS[modality];

  // ALWAYS POST, even when we are only handing over a URL. Credentials in a query
  // string end up in fetch error text, which Deno quotes verbatim, which used to
  // reach the browser through the outer error handler.
  const form = new FormData();
  if (modality === "image" && input.sourceUrl && !input.blob) {
    form.append("url", input.sourceUrl);
  } else {
    if (!input.blob) throw new ProviderError("No media bytes to send");
    form.append(
      modality === "audio" ? "audio" : "media",
      input.blob,
      ensureExtension(input.filename, input.blob.type, modality),
    );
  }
  form.append("models", model);
  form.append("api_user", user);
  form.append("api_secret", secret);
  // One frame every two seconds. Halving the interval doubles the cost, and face
  // swaps rarely last under two seconds, so the extra sampling buys very little.
  if (modality === "video") form.append("interval", "2");

  let res: Response;
  try {
    res = await fetch(endpoint, { method: "POST", body: form });
  } catch (err) {
    // Network-level failure: redacted, and marked as retryable with bytes.
    throw new ProviderFetchError(`Sightengine unreachable: ${redact((err as Error).message)}`);
  }

  const json = await res.json().catch(() => null);
  if (!json) throw new ProviderError(`Sightengine returned non-JSON (HTTP ${res.status})`);
  if (!res.ok || json.status === "failure") {
    const code = json?.error?.code ? ` [${json.error.code}]` : "";
    const message = `Sightengine${code}: ${json?.error?.message ?? `HTTP ${res.status}`}`;
    // Only a failure to FETCH the URL is worth retrying with the bytes. A quota
    // error retried this way just spends a second doomed call.
    const fetchSide = /1201|could not (be )?(download|fetch)|url|unreachable|timed out/i.test(message) &&
      !/usage limit|quota|operations/i.test(message);
    throw fetchSide ? new ProviderFetchError(message) : new ProviderError(message);
  }

  // Charge the real cost, as the provider reports it, against the ledger.
  recordSpend("sightengine", modality, Number(json?.request?.operations) || estimateOps(modality, input.tile));

  const signals: Signal[] = [];
  let score = 0;

  if (modality === "video") {
    const frames: Array<{ type?: Record<string, number> }> = json?.data?.frames ?? [];
    const perFrame = frames
      .map((f) => f?.type?.ai_generated)
      .filter((v): v is number => typeof v === "number");

    // No frames scored is NOT a clean clip. It is no measurement, and returning 0
    // here used to produce verdict "authentic" from an empty answer.
    if (!perFrame.length) {
      throw new ProviderError("Sightengine returned no frames with a usable score");
    }

    const peak = Math.max(...perFrame);
    const mean = perFrame.reduce((a, b) => a + b, 0) / perFrame.length;
    score = peak;
    signals.push(
      { key: "peak_frame", label: "Strongest frame", score: peak },
      { key: "mean_frame", label: "Clip average", score: mean },
      { key: "frames", label: `${perFrame.length} frames sampled`, score: 0 },
    );
  } else {
    const t: Record<string, number | undefined> = json?.type ?? {};
    const ai = t.ai_generated ?? t.ai_music ?? t.ai_speech;
    const df = t.deepfake;

    // Same rule as video: an answer with no model scores is not a score of zero.
    if (typeof ai !== "number" && typeof df !== "number") {
      throw new ProviderError("Sightengine returned no model scores for this media");
    }

    score = Math.max(typeof ai === "number" ? ai : 0, typeof df === "number" ? df : 0);
    if (typeof t.ai_generated === "number") {
      signals.push({ key: "ai_generated", label: "AI-generated", score: t.ai_generated });
    }
    if (typeof t.deepfake === "number") {
      signals.push({ key: "deepfake", label: "Face swap / deepfake", score: t.deepfake });
    }
    if (typeof t.ai_music === "number") {
      signals.push({ key: "ai_music", label: "AI-generated audio", score: t.ai_music });
    }

    const gens: Record<string, number> = (json?.type?.ai_generators ?? {}) as Record<string, number>;
    const top = Object.entries(gens).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] > 0.1) signals.push({ key: `gen_${top[0]}`, label: `Looks like ${top[0]}`, score: top[1] });
  }

  return finalise(
    {
      modality,
      provider: "sightengine",
      model,
      score,
      signals,
      requestId: json?.request?.id ?? null,
      simulated: false,
    },
    startedAt,
    attempts,
  );
}

// ---------------------------------------------------------------------------
// Provider: Reality Defender
//
// Free tier is 50 scans a MONTH. Wired in as a straight public fallback it would be
// gone in days and both providers would be dark at once, so by default it serves
// audio only — the thing Sightengine genuinely cannot do — and is held in reserve
// for images. DETECTOR_RD_IMAGE_FALLBACK=true opts into the other behaviour.
// ---------------------------------------------------------------------------

const RD_BASE = "https://api.prd.realitydefender.xyz";

/** Reality Defender has reported both 0..1 and 0..100 over time. Force it if you know. */
const RD_SCALE = (Deno.env.get("REALITY_DEFENDER_SCORE_SCALE") ?? "auto").toLowerCase();

function rdNormalise(raw: number): number {
  if (RD_SCALE === "percent") return raw / 100;
  if (RD_SCALE === "unit") return raw;
  return raw > 1 ? raw / 100 : raw; // auto — ambiguous at exactly 1, hence the override
}

async function realityDefender(
  input: Input,
  modality: Modality,
  startedAt: number,
  attempts: string[],
): Promise<DetectionResult> {
  const key = Deno.env.get("REALITY_DEFENDER_API_KEY");
  if (!key) throw new ProviderUnavailable("Reality Defender API key not set");
  if (modality === "video") throw new ProviderUnavailable("Reality Defender free tier covers image and audio only");
  if (!input.blob) throw new ProviderError("Reality Defender needs the file bytes");

  const filename = ensureExtension(input.filename, input.blob.type, modality);
  const headers = { "X-API-KEY": key, "Content-Type": "application/json" };

  const signRes = await fetch(`${RD_BASE}/api/files/aws-presigned`, {
    method: "POST",
    headers,
    body: JSON.stringify({ fileName: filename }),
  });
  if (!signRes.ok) throw new ProviderError(`Reality Defender presign failed (${signRes.status})`);
  const sign = await signRes.json();
  const signedUrl: string | undefined = sign?.response?.signedUrl ?? sign?.signedUrl;
  const requestId: string | undefined = sign?.requestId ?? sign?.mediaId ?? sign?.response?.requestId;
  if (!signedUrl || !requestId) throw new ProviderError("Reality Defender presign response missing signedUrl/requestId");

  // S3 presigned PUTs commonly require the content type the URL was signed for.
  const put = await fetch(signedUrl, {
    method: "PUT",
    headers: input.blob.type ? { "Content-Type": input.blob.type } : undefined,
    body: input.blob,
  });
  if (!put.ok) throw new ProviderError(`Reality Defender upload failed (${put.status})`);

  const deadline = Date.now() + 30_000;
  let payload: Record<string, unknown> | null = null;
  let status = "ANALYZING";
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1500));
    const poll = await fetch(`${RD_BASE}/api/media/users/${requestId}`, { headers: { "X-API-KEY": key } });
    if (!poll.ok) continue;
    payload = await poll.json();
    status =
      (payload?.resultsSummary as Record<string, string>)?.status ?? (payload?.status as string) ?? "ANALYZING";
    if (status && status !== "ANALYZING") break;
  }
  if (!payload || status === "ANALYZING") throw new ProviderError("Reality Defender analysis timed out after 30s");

  recordSpend("realitydefender", modality, 1);

  const summary = (payload.resultsSummary ?? {}) as Record<string, unknown>;
  const meta = (summary.metadata ?? {}) as Record<string, number>;
  const raw = meta.finalScore;

  // No score means no measurement. The previous version substituted 0.9 or 0.05
  // here and returned it with simulated:false — an invented number presented as a
  // reading, which is the exact thing this tool exists not to do.
  if (typeof raw !== "number") {
    throw new ProviderError(`Reality Defender returned no finalScore (status ${status})`);
  }
  const score = rdNormalise(raw);

  const models = (payload.models ?? []) as Array<Record<string, unknown>>;
  const signals: Signal[] = models
    .filter((m) => typeof m.finalScore === "number")
    .slice(0, 5)
    .map((m) => ({
      key: String(m.name ?? "model"),
      label: String(m.name ?? "model"),
      score: rdNormalise(m.finalScore as number),
    }));

  return finalise(
    {
      modality,
      provider: "realitydefender",
      model: "reality-defender-ensemble",
      score,
      signals,
      requestId,
      simulated: false,
      notes: `Provider status: ${status}`,
    },
    startedAt,
    attempts,
  );
}

// ---------------------------------------------------------------------------
// Provider: mock — offline rehearsal ONLY, and never fabricates evidence.
// finalise() forces verdict "unavailable" whenever simulated is true.
// ---------------------------------------------------------------------------

async function mock(
  input: Input,
  modality: Modality,
  startedAt: number,
  attempts: string[],
): Promise<DetectionResult> {
  if (Deno.env.get("DETECTOR_ALLOW_MOCK") !== "true") {
    throw new ProviderUnavailable("Mock disabled (set DETECTOR_ALLOW_MOCK=true to rehearse offline)");
  }
  let score = 0;
  if (input.blob) {
    const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(await input.blob.arrayBuffer()));
    score = new DataView(digest).getUint32(0) / 0xffffffff;
  }
  return finalise(
    {
      modality,
      provider: "mock",
      model: "none",
      score,
      signals: [], // no fabricated evidence, ever
      requestId: null,
      simulated: true,
      notes: "Simulated — no detection model ran. This number is a hash, not a measurement.",
    },
    startedAt,
    attempts,
  );
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

const ADAPTERS: Record<
  ProviderName,
  (i: Input, k: Modality, t: number, a: string[]) => Promise<DetectionResult>
> = { sightengine, realitydefender: realityDefender, mock };

function chain(modality: Modality, requested?: string): ProviderName[] {
  if (requested && requested in ADAPTERS) return [requested as ProviderName, "mock"];
  const override = Deno.env.get(`DETECTOR_${modality.toUpperCase()}_PROVIDER`);
  if (override && override in ADAPTERS) return [override as ProviderName, "mock"];
  if (modality === "audio") return ["realitydefender", "mock"];
  if (modality === "video") return ["sightengine", "mock"];
  return Deno.env.get("DETECTOR_RD_IMAGE_FALLBACK") === "true"
    ? ["sightengine", "realitydefender", "mock"]
    : ["sightengine", "mock"];
}

/** Run the provider chain over one piece of media. Throws only on hard errors. */
async function analyse(
  input: Input,
  modality: Modality,
  requestedProvider: string | undefined,
  startedAt: number,
  attempts: string[],
): Promise<DetectionResult | null> {
  let retriedWithBytes = false;
  for (const name of chain(modality, requestedProvider)) {
    try {
      return await ADAPTERS[name](input, modality, startedAt, [...attempts]);
    } catch (err) {
      const message = redact((err as Error).message);
      attempts.push(message);
      logWarn(`[verify-media] ${name} declined: ${message}`);

      // Retry with the bytes ONLY when the provider could not fetch the URL. A
      // quota or credential failure retried this way spends a second doomed call.
      if (
        name === "sightengine" &&
        err instanceof ProviderFetchError &&
        !retriedWithBytes &&
        !input.blob &&
        input.sourceUrl
      ) {
        retriedWithBytes = true;
        try {
          const fetched = await fetchRemote(input.sourceUrl);
          if (fetched.blob.size <= MAX_BYTES[modality]) {
            input.blob = fetched.blob;
            input.filename = fetched.filename;
            return await sightengine(input, modality, startedAt, [...attempts]);
          }
          attempts.push(`sightengine retry: media over the ${Math.round(MAX_BYTES[modality] / 1024 / 1024)} MB limit`);
        } catch (retryErr) {
          attempts.push(`sightengine retry: ${redact((retryErr as Error).message)}`);
        }
      }
      if (!(err instanceof ProviderUnavailable) && !(err instanceof ProviderError)) throw err;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const json = (body: unknown, status = 200) => {
    // `attempts` carries provider names, plan messages and config hints. That is
    // diagnostic detail for whoever runs the service, not for whoever visits it —
    // it stays in the logs unless DEBUG is on.
    const payload = DEBUG
      ? body
      : JSON.parse(JSON.stringify(body), (key, value) => (key === "attempts" ? undefined : value));
    return new Response(JSON.stringify(payload), {
      status,
      headers: { ...CORS, "Content-Type": "application/json" },
    });
  };

  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const startedAt = performance.now();
  const attempts: string[] = [];
  const caps = capabilities();

  try {
    const contentType = req.headers.get("content-type") ?? "";

    // ---- Free actions: no provider call, no detection budget ---------------
    if (contentType.includes("application/json")) {
      const peek = await req.clone().json().catch(() => ({}));

      if (peek?.action === "capabilities") return json({ ok: true, capabilities: caps });

      // A daily cron can call this and alert if ok is false or budget is spent.
      // It runs no detection, so it costs nothing to call as often as you like.
      if (peek?.action === "health") {
        const usage = await readUsage();
        const headroom = Math.max(0, ROLLING_CAP - usage.rollingOps);
        return json({
          ok: !usage.degraded && headroom > 0 && (caps.image || caps.audio),
          request: {
            countryHeader: req.headers.get("cf-ipcountry") ?? null,
            headerNames: [...req.headers.keys()],
          },
          health: {
            capabilities: caps,
            ledger: usage.degraded ? "unavailable" : "ok",
            budget: {
              dayOps: usage.dayOps,
              dailyCap: DAILY_CAP,
              rollingOps: usage.rollingOps,
              rollingCap: ROLLING_CAP,
              rollingHeadroom: headroom,
            },
            note: usage.degraded
              ? "Spend ledger unreachable — run detector_spend.sql and confirm SUPABASE_SERVICE_ROLE_KEY is available to this function."
              : headroom <= 0
              ? "30-day allowance spent. Capacity returns gradually as older checks age out."
              : null,
          },
        });
      }

      // ---- Where else does this image appear? -------------------------------
      if (peek?.action === "provenance" && peek?.imageUrl) {
        const gate = checkRateLimit(req);
        if (!gate.ok) return json({ ok: false, code: gate.code, error: gate.error }, gate.status);
        try {
          assertPublicUrl(String(peek.imageUrl));
          const { pages, labels } = await findMatchingPages(String(peek.imageUrl));
          return json({ ok: true, pages, labels });
        } catch (err) {
          const unavailable = err instanceof ProviderUnavailable;
          logWarn(`[verify-media] provenance: ${(err as Error).message}`);
          // Provenance is an optional extra: the client silently falls back to the
          // manual search links. Answer 200 so a missing key is not surfaced to the
          // visitor as a failed request.
          return json({
            ok: false,
            code: unavailable ? "PROVENANCE_UNAVAILABLE" : "PROVENANCE_FAILED",
            error: unavailable
              ? "Automatic lookup is not available right now."
              : "That lookup could not be completed.",
          });
        }
      }

      // ---- Image proxy -----------------------------------------------------
      // Region probing crops the image in a <canvas>. A cross-origin image taints
      // the canvas and blocks readback, so remote images are served back through
      // this same origin. No provider is called, so this spends no detection budget.
      if (peek?.action === "proxy" && peek?.url) {
        const gate = checkRateLimit(req);
        if (!gate.ok) return json({ ok: false, code: gate.code, error: gate.error }, gate.status);

        const resolved = await resolveMedia(String(peek.url));
        if (!/^image\//.test(resolved.mime) && resolved.mime) {
          return json({ ok: false, code: "NOT_MEDIA", error: "That URL is not an image." }, 415);
        }
        const fetched = await fetchRemote(resolved.url);
        if (fetched.blob.size > MAX_BYTES.image) {
          return json({ ok: false, code: "TOO_LARGE", error: "Image too large to map." }, 413);
        }
        return new Response(fetched.blob, {
          headers: {
            ...CORS,
            "Content-Type": fetched.blob.type || "image/jpeg",
            "Cache-Control": "public, max-age=300",
          },
        });
      }
    }

    const limit = checkRateLimit(req);
    if (!limit.ok) return json({ ok: false, code: limit.code, error: limit.error }, limit.status);

    // ---- Uploaded file -----------------------------------------------------
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();

      const ctx: CheckContext = {
        req,
        source: (form.get("source") as string) ?? "web",
        partnerId: (form.get("partner_id") as string) ?? null,
        campaignTag: (form.get("campaign_tag") as string) ?? null,
        isTest: form.get("is_test") === "true",
      };

      const file = form.get("file");
      if (!(file instanceof File)) return json({ ok: false, error: "No file supplied" }, 400);

      const kind = form.get("kind") as string | null;
      const provider = (form.get("provider") as string) ?? undefined;
      const tile = form.get("mode") === "tile";
      const modality: Modality =
        kind === "image" || kind === "video" || kind === "audio" ? kind : inferModality(file.name, file.type);

      if (modality === "audio" && !caps.audio) {
        recordCheck(ctx, modality, { resultType: "refused", refused: true, refusalReason: "modality_unavailable" });
        return json({ ok: false, code: "AUDIO_UNSUPPORTED", error: AUDIO_MESSAGE, capabilities: caps }, 501);
      }
      if (modality === "video" && !caps.video) {
        recordCheck(ctx, modality, { resultType: "refused", refused: true, refusalReason: "modality_unavailable" });
        return json({ ok: false, code: "VIDEO_PAUSED", error: VIDEO_MESSAGE, capabilities: caps }, 503);
      }

      if (file.size === 0) return json({ ok: false, error: "Empty media" }, 400);
      if (file.size > MAX_BYTES[modality]) {
        return json(
          {
            ok: false,
            code: "TOO_LARGE",
            error: `${modality} must be under ${Math.round(MAX_BYTES[modality] / 1024 / 1024)} MB`,
          },
          413,
        );
      }

      // Alpha check happens before any provider call, so a refusal spends nothing.
      if (modality === "image") {
        let head: Uint8Array | null = null;
        try {
          head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer());
        } catch {
          head = null;
        }
        if (head && bytesHaveAlpha(head)) {
          recordCheck(ctx, "image", { resultType: "refused", refused: true, refusalReason: "transparent_background" });
          return json(transparentRefusalBody(), 200);
        }
      }

      const budget = await checkBudget(estimateOps(modality, tile));
      if (!budget.ok) return json({ ok: false, code: budget.code, error: budget.error }, budget.status);

      const result = await analyse(
        { blob: file, filename: file.name || "upload", sourceUrl: null, tile },
        modality,
        provider,
        startedAt,
        attempts,
      );
      if (!result) {
        const friendly = humaniseProviderError(attempts.join(" | "), file.name || "");
        recordCheck(ctx, modality, { resultType: "refused", refused: true, refusalReason: "no_provider" });
        return json({
          ok: false,
          code: "NO_PROVIDER",
          error: friendly ?? "No detection provider could analyse this media.",
          attempts,
        });
      }
      recordCheck(ctx, modality, { resultType: result.verdict, refused: false, model: `${result.provider}:${result.model}` });
      return json({ ok: true, result });
    }

    // ---- URL ---------------------------------------------------------------
    const body = await req.json().catch(() => ({}));

    const ctx: CheckContext = {
      req,
      source: body.source ?? "web",
      partnerId: body.partner_id ?? null,
      campaignTag: body.campaign_tag ?? null,
      isTest: body.is_test === true,
    };

    if (!body?.url && !body?.mediaUrl) return json({ ok: false, error: "Supply a file or a url" }, 400);

    const provider: string | undefined = body.provider;
    const requestedKind: string | undefined = body.kind;

    // A specific item picked from a page's chooser bypasses discovery entirely.
    const explicit: string | null = body.mediaUrl ?? null;
    let pageUrl: string | null = explicit ? (body.url ?? null) : null;
    let targets: Candidate[] = [];
    let alternatives: Candidate[] = [];

    // Remember what the person actually typed, so a redirect to somewhere else can
    // be reported rather than silently analysed.
    let requestedDomain: string | null = null;
    let redirectedTo: string | null = null;
    let pageHtml: string | null = null;
    if (body.url) {
      try {
        requestedDomain = registrableDomain(new URL(String(body.url)).hostname);
      } catch {
        requestedDomain = null;
      }
    }

    if (explicit) {
      const r = await resolveMedia(explicit);
      targets = [{ url: r.url, kind: kindFromUrl(r.url), source: "you picked it", rank: 100 }];
      if (r.mime) targets[0].kind = inferModality(r.url, r.mime);
    } else {
      const resolved = await resolveMedia(String(body.url));

      try {
        const landed = registrableDomain(new URL(resolved.url).hostname);
        if (requestedDomain && landed !== requestedDomain) redirectedTo = landed;
      } catch {
        // unparseable final URL — nothing to compare
      }

      if (/^(text\/html|application\/xhtml)/.test(resolved.mime)) {
        // A page, not a file. Find what is on it rather than sending the user away.
        pageUrl = resolved.url;
        const host = new URL(resolved.url).hostname;

        // Login-walled platforms serve us branding, not the post. Scraping one and
        // scoring whatever comes back would put a verdict on a site logo.
        if (WALLED_PLATFORMS.test(host)) {
          return json(
            {
              ok: false,
              code: "LOGIN_WALLED",
              error:
                "This site doesn't let us see the post itself, only its branding. Right-click the image and copy its address, or save it and upload the file.",
              sourcePage: resolved.url,
            },
            422,
          );
        }

        pageHtml = await fetchHtml(resolved.url);
        // Only offer media this deployment can actually check, so a paused modality
        // never becomes a dead end the user has to discover by clicking.
        const candidates = extractCandidates(pageHtml, resolved.url).filter((c) =>
          c.kind === "image" ? caps.image : c.kind === "video" ? caps.video : caps.audio,
        );
        if (!candidates.length) {
          return json(
            {
              ok: false,
              code: "NO_MEDIA_ON_PAGE",
              error: "That page loaded, but no image, video or audio could be found on it.",
              sourcePage: resolved.url,
            },
            415,
          );
        }
        targets = candidates.slice(0, MAX_CANDIDATE_ATTEMPTS);
        alternatives = candidates.slice(1, 7);
      } else {
        targets = [
          {
            url: resolved.url,
            kind:
              requestedKind === "image" || requestedKind === "video" || requestedKind === "audio"
                ? requestedKind
                : inferModality(resolved.url, resolved.mime),
            source: "direct link",
            rank: 100,
          },
        ];
      }
    }

    let lastModality: Modality = targets[0]?.kind ?? "image";
    for (const target of targets) {
      const modality: Modality =
        requestedKind === "image" || requestedKind === "video" || requestedKind === "audio"
          ? requestedKind
          : target.kind;
      lastModality = modality;

      if (modality === "audio" && !caps.audio) {
        recordCheck(ctx, modality, { resultType: "refused", refused: true, refusalReason: "modality_unavailable" });
        return json({ ok: false, code: "AUDIO_UNSUPPORTED", error: AUDIO_MESSAGE, capabilities: caps }, 501);
      }
      if (modality === "video" && !caps.video) {
        recordCheck(ctx, modality, { resultType: "refused", refused: true, refusalReason: "modality_unavailable" });
        return json({ ok: false, code: "VIDEO_PAUSED", error: VIDEO_MESSAGE, capabilities: caps }, 503);
      }

      const input: Input = {
        blob: null,
        filename: new URL(target.url).pathname.split("/").filter(Boolean).pop() ?? "remote-media",
        sourceUrl: target.url,
      };

      // Sniff the resolved URL's header bytes before any provider is called, so a
      // refusal costs nothing. This covers the URL path as well as uploads.
      if (modality === "image" && (await urlHasAlpha(target.url))) {
        recordCheck(ctx, "image", { resultType: "refused", refused: true, refusalReason: "transparent_background" });
        return json(transparentRefusalBody(), 200);
      }

      // Budget is checked per candidate, because a page can cost two checks.
      const budget = await checkBudget(estimateOps(modality));
      if (!budget.ok) return json({ ok: false, code: budget.code, error: budget.error }, budget.status);

      // Only Sightengine can fetch an image itself; everything else needs bytes.
      if (modality !== "image") {
        try {
          const fetched = await fetchRemote(target.url);
          if (fetched.blob.size > MAX_BYTES[modality]) {
            attempts.push(`${target.url}: over the ${Math.round(MAX_BYTES[modality] / 1024 / 1024)} MB limit`);
            continue;
          }
          input.blob = fetched.blob;
          input.filename = fetched.filename;
        } catch (err) {
          attempts.push(`${target.url}: ${redact((err as Error).message)}`);
          continue;
        }
      }

      const result = await analyse(input, modality, provider, startedAt, attempts);
      if (result) {
        result.sourcePage = pageUrl;
        result.analysedUrl = target.url;
        result.analysedVia = pageUrl || explicit ? target.source : null;
        result.alternatives = alternatives.filter((c) => c.url !== target.url);

        // A still standing in for a video is the one result that reads as more than
        // it is: "checked" on a YouTube link would be taken to mean the video.
        const fromVideoPlatform = pageUrl ? VIDEO_PLATFORMS.test(new URL(pageUrl).hostname) : false;
        result.analysedIsPoster =
          modality === "image" && (target.source === "video poster" || fromVideoPlatform);
        if (result.analysedIsPoster) {
          result.limitations = [
            "This verdict describes the preview image, not the video behind it.",
            ...result.limitations,
          ];
        }

        result.requestedDomain = requestedDomain;
        result.redirectedTo = redirectedTo;
        result.caption = pageHtml && pageUrl ? extractCaption(pageHtml, target.url, pageUrl) : null;

        recordCheck(ctx, modality, { resultType: result.verdict, refused: false, model: `${result.provider}:${result.model}` });
        return json({ ok: true, result });
      }
    }

    recordCheck(ctx, lastModality, { resultType: "refused", refused: true, refusalReason: "no_provider" });
    const friendly = humaniseProviderError(attempts.join(" | "), targets[0]?.url ?? "");
    return json({
      ok: false,
      code: "NO_PROVIDER",
      error: friendly ?? "No detection provider could analyse this media.",
      sourcePage: pageUrl,
      attempts,
    });
  } catch (err) {
    // NEVER return the raw message: Deno puts request URLs into fetch errors, and
    // those URLs used to carry api_user and api_secret.
    logError("[verify-media] failed", err);
    return json(
      {
        ok: false,
        code: "UNEXPECTED",
        error: "Something went wrong at our end and the check could not be completed.",
        attempts,
      },
      500,
    );
  }
});
