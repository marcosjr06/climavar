// src/lib/deepfake/education.ts
//
// Picks ONE short educational note to show with a result, chosen from what we
// actually know about that check.
//
// The text is fixed. What adapts is which note is chosen — so nothing here is
// invented about a specific image, and the panel still feels like it is about the
// picture in front of the user rather than boilerplate they have already scrolled
// past nine times.
//
// Three mechanisms do the work:
//   1. The disclosure LABEL is a question about this result, so it earns the click.
//   2. Notes have conditions. Only ones that fit this check are eligible.
//   3. Notes already seen are deprioritised, so a returning user gets new material
//      until they have seen everything, then the cycle restarts.

import type { DetectionResult } from "./types";

/**
 * Whether to tell people the detector misses a lot.
 *
 * The independent VendorBench-100 benchmark (July 2026) measured the model behind
 * this checker catching about a quarter of hard fakes, with zero false alarms on
 * genuine images. Including that is the honest choice — a clean result here really
 * does mean very little, and someone treating green as a verdict is the exact
 * false confidence the rest of this copy exists to prevent.
 *
 * Set to false if you would rather not say it. Nothing else changes.
 */
const INCLUDE_RECALL_CAVEAT = true;

export interface CheckContext {
  result: DetectionResult;
  /** Uploaded file details, when the check came from an upload. */
  fileName?: string;
  fileType?: string;
  /** Natural pixel size, once the thumbnail has loaded. Optional. */
  pixelWidth?: number;
  pixelHeight?: number;
}

export interface Note {
  id: string;
  heading: string;
  body: string;
  /** Higher wins when several notes fit. Specific beats general. */
  priority: number;
  applies: (c: CheckContext) => boolean;
}

// ---------------------------------------------------------------------------
// Small readers over the result, so the conditions below stay legible
// ---------------------------------------------------------------------------

const signal = (r: DetectionResult, key: string) => r.signals.find((s) => s.key === key)?.score ?? null;
const aiScore = (r: DetectionResult) => signal(r, "ai_generated");
const swapScore = (r: DetectionResult) => signal(r, "deepfake");
const namedGenerator = (r: DetectionResult) => r.signals.find((s) => s.key.startsWith("gen_")) ?? null;

/**
 * Screenshots and re-saves are the commonest thing people paste and the weakest
 * evidence, so it is worth saying so when we can tell. Three signals, any of which
 * is enough: the filename says screenshot, the image is small enough that it has
 * clearly been resized, or it is a PNG that does not look like it came off a camera
 * (cameras write JPEG; a PNG photo has almost always been through something).
 */
function looksRecycled(c: CheckContext): boolean {
  const name = (c.fileName ?? "").toLowerCase();
  if (/screen\s?shot|scrn|capture|snip/.test(name)) return true;

  const smallestSide = Math.min(c.pixelWidth ?? Infinity, c.pixelHeight ?? Infinity);
  if (smallestSide < 500) return true;

  const cameraNamed = /^(img|dsc|dscn|pxl|photo|image)[-_]?\d/.test(name);
  return c.fileType === "image/png" && !cameraNamed;
}

// ---------------------------------------------------------------------------
// The one adaptive sentence — states what the two models found, nothing more
// ---------------------------------------------------------------------------

export function resultLine(result: DetectionResult): string {
  const ai = aiScore(result);
  const swap = swapScore(result);

  if (result.verdict === "uncertain") {
    return "This one is borderline. Treat it as unverified rather than as either answer.";
  }
  if (ai === null || swap === null) {
    return result.score >= 0.5
      ? "The checker found signs this was made or altered by AI."
      : "The checker found no signs of AI generation.";
  }

  const aiHigh = ai >= 0.5;
  const swapHigh = swap >= 0.5;

  if (aiHigh && !swapHigh) {
    return "This looks like a picture made by an AI generator, rather than a real photo someone edited.";
  }
  if (swapHigh && !aiHigh) {
    return "This looks like a real photo with someone's face swapped in. The background may be genuine — which is what makes this kind of edit convincing.";
  }
  if (aiHigh && swapHigh) {
    return "Both checks flagged this one: it looks generated, and it also carries signs of a face being replaced.";
  }
  return "Nothing was found. That is not the same as proof the image is real.";
}

// ---------------------------------------------------------------------------
// The disclosure label — a question about THIS result, not a generic heading
// ---------------------------------------------------------------------------

export function disclosureLabel(result: DetectionResult): string {
  if (result.redirectedTo) return "Why is this a different site?";
  if (result.analysedIsPoster) return "What exactly was checked here?";
  if (result.verdict === "uncertain") return "Why is this one inconclusive?";
  if (result.score >= 0.85) return "Why does this look generated?";
  if (result.score >= 0.5) return "What made this look suspicious?";
  return "What does “nothing found” actually mean?";
}

// ---------------------------------------------------------------------------
// The notes
// ---------------------------------------------------------------------------

export const NOTES: Note[] = [
  {
    id: "redirected",
    heading: "That link went somewhere else",
    body: "Domains expire and get resold, and the new owner points them wherever they like — often at advertising. The page checked here is not the one you asked for, so whatever the score says, it is about someone else's content.",
    priority: 110,
    applies: (c) => Boolean(c.result.redirectedTo),
  },
  {
    id: "thumbnail",
    heading: "This was the preview image",
    body: "Video pages publish a still to show in link previews, and that still is what was checked — not the video. A clip can be manipulated while its thumbnail is an ordinary photograph.",
    priority: 100,
    applies: (c) => c.result.analysedIsPoster === true,
  },
  {
    id: "swap-vs-generated",
    heading: "Two different things",
    body: "A generated picture has no real photo underneath — the scene and the person were made together. A face swap keeps a genuine photo and replaces one face, which is harder to spot because everything around it is real.",
    priority: 90,
    applies: (c) => {
      const ai = aiScore(c.result);
      const swap = swapScore(c.result);
      return ai !== null && swap !== null && Math.abs(ai - swap) >= 0.4;
    },
  },
  {
    id: "generator-fingerprint",
    heading: "How it can name a generator",
    body: "Each image generator leaves a slightly different statistical fingerprint, from its architecture and the data it learned on. That is how a checker can sometimes point at a family rather than just saying “synthetic”. Treat it as a resemblance, not a signature.",
    priority: 85,
    applies: (c) => {
      const g = namedGenerator(c.result);
      return g !== null && g.score >= 0.4;
    },
  },
  {
    id: "recycled",
    heading: "Screenshots weaken this",
    body: "The traces being measured survive in an original file but are worn away by screenshotting, re-saving and social platform compression. On a recycled image, a low score means much less than it looks like.",
    priority: 80,
    applies: looksRecycled,
  },
  {
    id: "cannot-see",
    heading: "You could not have seen this",
    body: "The checker does not look at the picture the way you do. It reads statistical patterns left behind when an image is generated — invisible at any zoom, on a screen of any size.",
    priority: 70,
    applies: (c) => c.result.score >= 0.5,
  },
  {
    id: "hands-advice",
    heading: "Counting fingers stopped working",
    body: "Checking hands, ears and teeth was useful against 2022-era generators and mostly is not now. It also backfires: someone who checks the hands, finds them normal and concludes an image is real has been misled by the method itself.",
    priority: 60,
    applies: () => true,
  },
  {
    id: "borderline",
    heading: "What a middling score means",
    body: "Scores near the middle are where these models are least reliable. It is not a weak yes or a weak no — it is the checker saying it cannot tell, which is different from either answer.",
    priority: 75,
    applies: (c) => c.result.verdict === "uncertain" || (c.result.score >= 0.25 && c.result.score < 0.6),
  },
  {
    id: "misses-a-lot",
    heading: "A clean result is not a clean bill of health",
    body: "Independent testing found the model behind this checker catches only about a quarter of the hardest fakes, though it almost never flags a genuine photo by mistake. So “nothing found” is weak evidence, while “found something” is worth taking seriously.",
    priority: 72,
    applies: (c) => INCLUDE_RECALL_CAVEAT && c.result.score < 0.5,
  },
  {
    id: "one-image-of-many",
    heading: "One image from that page",
    body: "Pages carry many pictures — the article photo, adverts, avatars, logos. Only the one shown here was checked, and a different image on the same page could give a completely different answer.",
    priority: 62,
    applies: (c) => Boolean(c.result.sourcePage),
  },
  {
    id: "intent",
    heading: "This cannot tell you why",
    body: "Misinformation is false content shared in error. Disinformation is false content deployed deliberately. The difference between them is intent, and no detector can measure intent — this reports what an image appears to be, never what anyone meant by it.",
    priority: 55,
    applies: () => true,
  },
  {
    id: "made-not-true",
    heading: "How it was made, not whether it is true",
    body: "This judges only how an image was produced. A genuine photograph carrying a false caption, or a real picture taken at a different event, passes cleanly — and that accounts for a large share of the misleading images in circulation.",
    priority: 50,
    applies: () => true,
  },
  {
    id: "next-steps",
    heading: "What to do next",
    body: "Search for the image to find where it first appeared and in what context. Consider who published it and whether they have a record. Where a source supports Content Credentials, check those — provenance is stronger evidence than detection whenever it exists.",
    priority: 45,
    applies: () => true,
  },
  {
    id: "probability",
    heading: "It is a probability, not a verdict",
    body: "The percentage is how strongly the traces match, not how certain anyone is. Two images with the same score can have very different explanations, and the checker cannot tell you which one you are looking at.",
    priority: 40,
    applies: () => true,
  },
];

// ---------------------------------------------------------------------------
// Remembering what someone has already read
// ---------------------------------------------------------------------------

const SEEN_KEY = "media-check-notes-seen";

export function getSeen(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return []; // private browsing, blocked storage — repetition is the worst case
  }
}

export function markSeen(id: string): void {
  try {
    const seen = getSeen();
    if (!seen.includes(id)) localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, id]));
  } catch {
    // nothing to do; the panel still works
  }
}

/**
 * Choose the note to show.
 *
 * Eligible notes are ranked by priority, then filtered to ones this person has not
 * read. When they have read every eligible note, the memory for those notes is
 * cleared and the highest-priority one comes back round — better a repeat than an
 * empty panel.
 */
export function pickNote(context: CheckContext): Note | null {
  const eligible = NOTES.filter((n) => n.applies(context)).sort((a, b) => b.priority - a.priority);
  if (!eligible.length) return null;

  const seen = getSeen();
  const fresh = eligible.filter((n) => !seen.includes(n.id));
  if (fresh.length) return fresh[0];

  // Everything relevant has been read — start the cycle again.
  try {
    const eligibleIds = new Set(eligible.map((n) => n.id));
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen.filter((id) => !eligibleIds.has(id))));
  } catch {
    // ignore
  }
  return eligible[0];
}

/** Everything the panel needs, in one call. */
export function buildEducation(context: CheckContext) {
  return {
    label: disclosureLabel(context.result),
    line: resultLine(context.result),
    note: pickNote(context),
  };
}
