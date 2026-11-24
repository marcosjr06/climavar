// Visit-scoped campaign attribution for checks.
//
// Reads campaign details from link parameters when someone arrives
// (?utm_source=, ?utm_campaign=, ?campaign=, ?partner=, ?partner_id=) and keeps
// them in sessionStorage, so every check made during the visit carries them.
// sessionStorage dies with the tab — no cookies, nothing persistent.
//
// PRIVACY. The referring website is reduced to its bare domain the moment it is
// read; the path and query string are discarded and never stored or sent.

const STORAGE_KEY = "climavar_attribution";

export interface Attribution {
  source: string | null;
  campaign_tag: string | null;
  partner_id: string | null;
  referrer_domain: string | null;
}

const TAG_RE = /^[A-Za-z0-9._:-]{1,64}$/;
const cleanTag = (v: string | null): string | null => {
  const t = v?.trim();
  return t && TAG_RE.test(t) ? t : null;
};

/** Bare domain only (no path, no query, no port, no www.). Null when unusable. */
const domainOf = (raw: string | null): string | null => {
  if (!raw) return null;
  try {
    const host = new URL(raw).hostname.replace(/^www\./, "").toLowerCase();
    return /^[a-z0-9.-]{1,253}$/.test(host) && host.includes(".") ? host : null;
  } catch {
    return null;
  }
};

let cached: Attribution | null | undefined;

function read(): Attribution {
  const empty: Attribution = { source: null, campaign_tag: null, partner_id: null, referrer_domain: null };
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl: Attribution = {
      source: cleanTag(params.get("utm_source")),
      campaign_tag: cleanTag(params.get("utm_campaign")) ?? cleanTag(params.get("campaign")),
      partner_id: cleanTag(params.get("partner")) ?? cleanTag(params.get("partner_id")),
      referrer_domain: domainOf(document.referrer),
    };

    let stored: Partial<Attribution> = {};
    try {
      stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || "{}") ?? {};
    } catch {
      stored = {};
    }

    // New link parameters win; otherwise keep what the visit started with.
    // The referrer domain is captured once, on arrival.
    const merged: Attribution = {
      source: fromUrl.source ?? (typeof stored.source === "string" ? stored.source : null),
      campaign_tag: fromUrl.campaign_tag ?? (typeof stored.campaign_tag === "string" ? stored.campaign_tag : null),
      partner_id: fromUrl.partner_id ?? (typeof stored.partner_id === "string" ? stored.partner_id : null),
      referrer_domain:
        fromUrl.referrer_domain ?? (typeof stored.referrer_domain === "string" ? stored.referrer_domain : null),
    };

    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Strict privacy settings can block storage; attribution simply won't persist across pages.
    }
    return merged;
  } catch {
    return empty;
  }
}

/** Attribution for this visit. Never throws; all fields null when absent. */
export function getAttribution(): Attribution {
  if (cached === undefined) cached = read();
  return cached;
}
