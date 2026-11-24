import { getAttribution } from "./attribution";

// App-level tagging for text claim checks.
//
// CAMPAIGN_TAG: set to a short tag (letters, digits, . _ : -) for an event window,
// e.g. "cop31-2026". Every check sends it while set. Set back to null afterwards.
// Can also be supplied at build time via VITE_CAMPAIGN_TAG.
export const CAMPAIGN_TAG: string | null =
  (import.meta.env.VITE_CAMPAIGN_TAG as string | undefined)?.trim() || null;

/** Browser timezone and locale. Never throws; null when unavailable. */
export function clientContext(): { timezone: string | null; locale: string | null } {
  let timezone: string | null = null;
  let locale: string | null = null;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    timezone = null;
  }
  try {
    locale = navigator.language || null;
  } catch {
    locale = null;
  }
  return { timezone, locale };
}

export function checkTags(source: "web" | "widget", partnerId?: string | null, campaign?: string | null) {
  const attribution = getAttribution();
  return {
    // An explicit argument (widget embed code) wins over a link parameter,
    // which wins over the build-time campaign tag.
    source: attribution.source ?? source,
    ...(partnerId ?? attribution.partner_id ? { partner_id: partnerId ?? attribution.partner_id } : {}),
    ...(campaign ?? attribution.campaign_tag ?? CAMPAIGN_TAG
      ? { campaign_tag: campaign ?? attribution.campaign_tag ?? CAMPAIGN_TAG }
      : {}),
    ...(attribution.referrer_domain ? { referrer_domain: attribution.referrer_domain } : {}),
    ...clientContext(),
  };
}
