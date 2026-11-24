// src/lib/deepfake/types.ts
// Shared contract between the edge function and the UI.
// Keep in sync with supabase/functions/verify-media/index.ts.

export type Modality = "image" | "video" | "audio";

export type Verdict =
  | "authentic"
  | "uncertain"
  | "suspect"
  | "manipulated"
  | "unavailable";

export type Certainty = "none" | "low" | "moderate" | "high";

export type ProviderName = "sightengine" | "realitydefender" | "mock";

export interface Signal {
  key: string;
  label: string;
  /** 0..1. Exactly 0 means "informational — render as text, not a bar". */
  score: number;
}

export interface DetectionResult {
  modality: Modality;
  provider: ProviderName;
  model: string;
  /** 0..1 likelihood the media is synthetic or manipulated. Higher = faker. */
  score: number;
  verdict: Verdict;
  /** 0..1 distance from the 0.5 coin-flip line. Diagnostic only — never show as "% confidence". */
  decisiveness: number;
  certainty: Certainty;
  /** The ONLY source of signal rows. Never add rows the function did not return. */
  signals: Signal[];
  requestId: string | null;
  latencyMs: number;
  /** true when no live model ran. Render as an unavailable state, not a verdict. */
  simulated: boolean;
  /**
   * Why each provider ahead of this one declined. Present only when the service runs
   * with DETECTOR_DEBUG=true — these strings name providers, plans and config flags,
   * which is diagnostic detail for the operator, not for visitors. The UI must work
   * when it is absent.
   */
  attempts?: string[];
  notes?: string;
  /** What this check cannot establish. Always rendered beneath the verdict. */
  limitations?: string[];

  /** Set when the user pasted a page rather than a direct media link. */
  sourcePage?: string | null;
  /** The exact media this verdict describes. ALWAYS show it — a verdict with no
   *  visible subject is an accusation nobody can check. */
  analysedUrl?: string | null;
  /** How it was chosen: "og:image", "img", "direct link", "you picked it". */
  analysedVia?: string | null;
  /** Other media found on the same page, for a "check a different one" chooser. */
  alternatives?: MediaCandidate[];
  /**
   * True when the analysed item is a still standing in for something else — a video
   * poster or a video platform's preview image. The verdict describes the picture,
   * NOT the video. The UI must say so plainly.
   */
  analysedIsPoster?: boolean;
  /**
   * Set when the submitted link redirected to a different site. Expired domains get
   * resold and repointed constantly, so what was analysed may have nothing to do
   * with what the person meant. Show this BEFORE the verdict, not as a footnote.
   */
  redirectedTo?: string | null;
  /** The domain the person typed, when it differs from the one analysed. */
  requestedDomain?: string | null;
  /**
   * The words the page attached to this image, quoted exactly. A caption is a
   * claim, and a claim is answerable by the text checker even when the photograph
   * itself is entirely genuine. Never paraphrase it before showing or checking it.
   */
  caption?: Caption | null;
}

/** Words a page attached to an image, with the part of the page they came from. */
export interface Caption {
  text: string;
  source: "figure caption" | "image description" | "page summary" | "page headline";
}

/** What this deployment can actually detect. Ask once on mount; adapt the UI to it. */
export interface Capabilities {
  image: boolean;
  video: boolean;
  audio: boolean;
  providers: { sightengine: boolean; realityDefender: boolean };
  audioNote: string | null;
  videoNote: string | null;
}

/** One piece of media found on a page. */
export interface MediaCandidate {
  url: string;
  kind: Modality;
  source: string;
  rank: number;
  width?: number;
  height?: number;
  alt?: string;
}

export type VerifyResponse =
  | { ok: true; result: DetectionResult }
  | { ok: true; capabilities: Capabilities }
  | {
      ok: false;
      error: string;
      code?: string;
      attempts?: string[];
      sourcePage?: string | null;
      capabilities?: Capabilities;
    };

export const VERDICT_COPY: Record<Verdict, { title: string; blurb: string }> = {
  authentic: {
    title: "No AI signature found",
    blurb: "No synthetic signals found. This is not proof the media is real.",
  },
  uncertain: {
    title: "Inconclusive",
    blurb: "Weak signals either way — treat as unverified.",
  },
  suspect: {
    title: "Likely synthetic",
    blurb: "Several indicators point to generated or altered media.",
  },
  manipulated: {
    // States what was found, not what the media "is" — the detector sees signals,
    // it does not establish a fact about the person who posted it.
    title: "Strong synthetic signals",
    blurb: "Strong indicators of AI generation or face replacement.",
  },
  unavailable: {
    title: "Detector unavailable",
    blurb: "No detection model ran. Nothing here is a measurement.",
  },
};

export const CERTAINTY_COPY: Record<Certainty, string> = {
  none: "not measured",
  low: "low certainty",
  moderate: "moderate certainty",
  high: "high certainty",
};

/** Never render a bare 0% or 100% — the model does not deal in certainties. */
export function formatScore(score: number): string {
  if (!Number.isFinite(score)) return "—";
  if (score < 0.01) return "<1%";
  if (score > 0.99) return ">99%";
  return `${Math.round(score * 100)}%`;
}

/** Upload ceilings, mirrored from the edge function. */
export const MAX_UPLOAD_BYTES: Record<Modality, number> = {
  image: 10 * 1024 * 1024,
  video: 25 * 1024 * 1024,
  audio: 15 * 1024 * 1024,
};

export function formatLatency(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}
