// src/lib/deepfake/nextSteps.ts
//
// The two things a person can do that Media Check cannot do for them.
//
// A genuine photograph reused out of context is the commonest form of visual
// climate misinformation — far commoner than anything generated. A real flood
// photograph from 2015 captioned as this week's flood scores under 1% here, and
// scores correctly: nothing was generated. The lie is in the caption and the date.
//
// Detection cannot reach that. Two free things can:
//
//   1. Reverse image search finds where a picture appeared before. An earlier
//      publication under a different caption settles the question outright.
//   2. The caption is a claim, and ClimaVAR already reviews climate claims. The
//      other half of the product is the right tool for the other half of the post.
//
// Neither produces a score, and neither is automated. That is the point: these
// hand the work back to a person, at the moment they have a reason to do it.

/** Reverse image search services, in the order they should be offered. */
export interface SearchEngine {
  id: "google" | "tineye" | "yandex";
  label: string;
  /** One line explaining what this one is good at. */
  hint: string;
  build: (imageUrl: string) => string;
}

export const SEARCH_ENGINES: SearchEngine[] = [
  {
    id: "google",
    label: "Google Lens",
    hint: "Broadest coverage; usually finds news use",
    build: (u) => `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(u)}`,
  },
  {
    id: "tineye",
    label: "TinEye",
    hint: "Sorts by oldest, which is what you want",
    build: (u) => `https://tineye.com/search?url=${encodeURIComponent(u)}`,
  },
  {
    id: "yandex",
    label: "Yandex",
    hint: "Often finds matches the others miss",
    build: (u) => `https://yandex.com/images/search?rpt=imageview&url=${encodeURIComponent(u)}`,
  },
];

/**
 * Reverse search needs a publicly fetchable address. An uploaded file has none,
 * so the buttons cannot work and we say so rather than offering a control that
 * silently fails.
 */
export function canReverseSearch(analysedUrl: string | null | undefined): boolean {
  if (!analysedUrl) return false;
  try {
    return /^https?:$/.test(new URL(analysedUrl).protocol);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Automatic lookup
//
// When a Google Vision key is configured, the service can list the pages already
// carrying this exact image, so the reader gets an answer instead of three buttons
// and an instruction. Without the key, the manual links above remain the offer.
//
// Two limits are not negotiable in how this is presented:
//   • The lookup returns pages, never dates. "Also appears on" is accurate;
//     "first published on" is not available and must never be implied.
//   • A list of pages is a lead, not a verdict. An agency photograph legitimately
//     syndicated and a 2015 flood relabelled as this week's look identical here.
// ---------------------------------------------------------------------------

import { supabase } from "@/integrations/supabase/client";

export interface ProvenancePage {
  url: string;
  title: string | null;
  host: string;
  /** "exact" = same image; "similar" = matched by appearance only. */
  match?: "exact" | "similar";
}

export type ProvenanceState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "found"; pages: ProvenancePage[]; labels: string[] }
  | { status: "none" }
  | { status: "unavailable" };

/**
 * Ask where else an image appears. Never throws: a failed lookup falls back to
 * "unavailable", and the manual search links are shown instead.
 */
export async function fetchProvenance(imageUrl: string): Promise<ProvenanceState> {
  try {
    const { data, error } = await supabase.functions.invoke("verify-media", {
      body: { action: "provenance", imageUrl },
    });
    if (error || !data || data.ok !== true) return { status: "unavailable" };
    const pages: ProvenancePage[] = Array.isArray(data.pages) ? data.pages : [];
    const labels: string[] = Array.isArray(data.labels)
      ? data.labels.filter((l: unknown): l is string => typeof l === "string")
      : [];
    return pages.length ? { status: "found", pages, labels } : { status: "none" };
  } catch {
    return { status: "unavailable" };
  }
}
