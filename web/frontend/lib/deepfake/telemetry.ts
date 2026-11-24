// src/lib/deepfake/telemetry.ts
//
// Anonymous measurement for Media Check.
//
// PRIVACY. This is a misinformation tool. Someone may be checking an image that is
// sensitive, or that implicates them, or that they are frightened of. Nothing about
// the image is ever recorded: no URL, no filename, no dimensions, and no hash —
// a hash would let anyone holding the data confirm whether a given picture had been
// checked, which is exactly the capability we should not create.
//
// NO DEVICE STORAGE. The session id lives in a module variable and dies with the
// page. It is not a cookie and not localStorage, so it identifies nothing beyond
// "these events came from one page view" and does not, on its own, create a
// consent obligation for analytics.
//
// Measurement must never affect the feature. Every call is fire-and-forget and
// swallows its own errors. If logging breaks, checks keep working.
//
// v2: the person's expectation is collected as an optional control beside the
// input, not as a question during the wait. Checks return in about a second, which
// is far too short to read a question and answer it — and the alternative, holding
// a finished result back until someone responds, would mean degrading the tool to
// harvest data. The expectation now rides on the check event itself.

import { supabase } from "@/integrations/supabase/client";

export type EventName =
  | "check"
  | "explanation_opened"
  | "reverse_search"
  | "caption_handoff";
export type Prior = "thought_real" | "suspicious" | "skipped";

let sessionId: string | null = null;

/** Random per page view, held in memory only. */
export function getSessionId(): string {
  if (!sessionId) {
    sessionId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `s_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  }
  return sessionId;
}

interface EventFields {
  /** How the media arrived: upload, a direct file link, or a page we read. */
  input_mode?: "upload" | "direct_link" | "page";
  modality?: string;
  verdict?: string;
  score?: number;
  provider?: string;
  latency_ms?: number;
  /** "ok", or the failure code the service returned. */
  outcome?: string;
  /** Which educational note was shown, so we can see which ones get opened. */
  note_id?: string;
  /**
   * What the person expected before they saw the verdict. Recorded on the check
   * row itself so no session join is needed to read it, and only ever set from a
   * control the person used before submitting.
   */
  prior?: Prior;
  /** Which reverse-image-search service was opened: 'google' | 'tineye' | 'yandex'. */
  engine?: string;
}

export function logEvent(event: EventName, fields: EventFields = {}): void {
  // Deliberately not awaited. Nothing in the UI should wait on measurement.
  void (async () => {
    try {
      await supabase.from("media_check_events").insert({
        session_id: getSessionId(),
        event,
        ...fields,
      });
    } catch {
      // Swallowed on purpose — a measurement failure must never surface to a user
      // or interrupt a check.
    }
  })();
}
