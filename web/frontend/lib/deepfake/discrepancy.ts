// src/lib/deepfake/discrepancy.ts
//
// Does what the page says about this image match where else the image turns up?
//
// This never concludes anything. It decides only whether to show the reader a
// neutral prompt to look, because a mismatch has innocent explanations at least as
// often as guilty ones: a caption describing context rather than content, a
// legitimate file photo, a syndicated agency image, or Google's label simply being
// wrong. Calling that "misinformation" would be an accusation against a publisher
// made by a university tool, on evidence that does not support it.
//
// THE ANCHOR IDEA. Comparing whole captions to page titles fails immediately on a
// multilingual tool: a Portuguese caption shares no words with English page titles,
// and every check would look like a discrepancy. So only ANCHORS are compared —
// place names, proper nouns and years. Those survive translation: "Pakistan" is
// Pakistan in every language, and 2022 is 2022. Common nouns are ignored entirely.
//
// The signal is one-directional. Anchors missing from everywhere the image appears
// is worth a look. Anchors present proves nothing at all — syndication looks exactly
// like corroboration — so a match produces no message either way.

/** Capitalised words that are usually sentence starts or furniture, not places. */
const NOT_ANCHORS = new Set([
  "the", "this", "that", "these", "those", "and", "but", "for", "with", "from",
  "photo", "photograph", "picture", "image", "file", "credit", "source", "above",
  "left", "right", "top", "bottom", "view", "shows", "showing", "during", "after",
  "before", "near", "over", "under", "between", "people", "man", "woman", "child",
  "children", "years", "year", "day", "week", "month", "reuters", "getty", "afp",
  "associated", "press", "archive", "stock",
]);

/** Months are capitalised and carry no location information. */
const MONTHS = new Set([
  "january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december",
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
]);

export interface Anchors {
  places: string[];
  years: string[];
}

/**
 * Pull the tokens worth comparing: capitalised words of four characters or more,
 * and four-digit years. Both survive translation; adjectives and verbs do not.
 *
 * The first word of the caption is dropped whatever it is. A capital there is
 * usually just a sentence start — "Flooding in Valencia" would otherwise contribute
 * "Flooding" as an anchor, and a page titled "Dhaka flooding archive" would then
 * count as a match on a photograph from a different country entirely. A genuine
 * place name almost always appears later in the sentence too.
 */
export function extractAnchors(text: string): Anchors {
  const years = [...text.matchAll(/\b(1[89]\d{2}|20\d{2})\b/g)].map((m) => m[1]);

  const withoutOpener = text.replace(/^\s*\S+\s*/, "");
  const places = [...withoutOpener.matchAll(/\b([A-Z][\p{L}'’-]{3,})\b/gu)]
    .map((m) => m[1])
    .filter((w) => !NOT_ANCHORS.has(w.toLowerCase()) && !MONTHS.has(w.toLowerCase()));

  return {
    places: [...new Set(places)],
    years: [...new Set(years)],
  };
}

export type DiscrepancyState =
  /** Not enough to compare, or the lookup found nothing. Say nothing. */
  | { status: "no-signal" }
  /** Anchors appear in what we found. Proves nothing; say nothing. */
  | { status: "consistent" }
  /**
   * Nothing checkable in the caption appears anywhere the image was found.
   * `reason` says which test fired, so the copy can be specific rather than vague.
   */
  | { status: "worth-checking"; missing: string[]; reason: "year" | "place" };

export interface DiscrepancyInput {
  caption: string;
  /** Titles of the pages the image was found on. */
  pageTitles: string[];
  /** Google's description of what the image depicts. */
  labels: string[];
}

/**
 * Compare and decide whether to prompt. Deliberately conservative: it stays silent
 * unless EVERY anchor in the caption is absent from everything we found. One match
 * is enough to keep quiet, because a partial match is exactly what an honest
 * caption about a real event looks like.
 */
export function assessDiscrepancy(input: DiscrepancyInput): DiscrepancyState {
  const haystack = [...input.pageTitles, ...input.labels].join(" ").toLowerCase();
  if (!haystack.trim()) return { status: "no-signal" };

  const anchors = extractAnchors(input.caption);

  // A year is the strongest test available. If the caption dates the picture, and
  // that year appears nowhere while OTHER years do, the picture is being dated
  // differently somewhere else — the exact signature of a recycled disaster photo.
  const captionYear = anchors.years[0];
  if (captionYear && !haystack.includes(captionYear)) {
    const otherYears = [...haystack.matchAll(/\b(1[89]\d{2}|20\d{2})\b/g)].map((m) => m[1]);
    if (otherYears.length) {
      return { status: "worth-checking", missing: [captionYear], reason: "year" };
    }
  }

  // A matching year is real corroboration, and it settles the question on its own.
  // Page titles are short and rarely name a village — "2022 UK storms gallery" will
  // never contain "Ashby" — so running the place test after a year has already
  // matched manufactures discrepancies out of ordinary headline brevity.
  if (captionYear && haystack.includes(captionYear)) return { status: "consistent" };

  // Fewer than two place anchors is too thin to read anything into. "A flooded
  // street after heavy rain" has nothing checkable in it, and silence is correct.
  if (anchors.places.length < 2) return { status: "no-signal" };

  const missing = anchors.places.filter((p) => !haystack.includes(p.toLowerCase()));

  // One match is enough to stay quiet. A partial match is what an honest caption
  // about a real event looks like once translation and abbreviation are allowed for.
  if (missing.length < anchors.places.length) return { status: "consistent" };

  return { status: "worth-checking", missing, reason: "place" };
}
