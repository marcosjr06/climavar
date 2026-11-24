// GA4 — the ONLY place gtag/dataLayer is initialised. Never send claim text, URLs,
// filenames or anything about media. Fire-and-forget: analytics must never affect a check.
// The measurement ID is public by design, so it lives here and loads synchronously.
type Params = Record<string, string | number | boolean | undefined>;
type W = Window & { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void } & Record<string, unknown>;

export const GA_MEASUREMENT_ID = "G-CHQ5T98T2B";
const OPT_OUT_KEY = "climavar_analytics_off";

let ready = false;
let started = false;
const queue: Array<[string, Params]> = [];

/** debug_mode for DebugView on localhost / preview builds, or with ?ga_debug=1. */
export function isDebug(): boolean {
  try {
    const h = window.location.hostname;
    return (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h.includes("id-preview--") ||
      h.endsWith(".lovableproject.com") ||
      new URLSearchParams(window.location.search).has("ga_debug")
    );
  } catch {
    return false;
  }
}

export function isAnalyticsOff(): boolean {
  try {
    return window.localStorage.getItem(OPT_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

/** Stops GA in this browser and remembers the choice. */
export function turnOffAnalytics(): void {
  try {
    window.localStorage.setItem(OPT_OUT_KEY, "1");
  } catch {
    /* ignore */
  }
  (window as unknown as W)[`ga-disable-${GA_MEASUREMENT_ID}`] = true;
  ready = false;
  queue.length = 0;
  try {
    const host = window.location.hostname;
    const domains = ["", host, "." + host, "." + host.split(".").slice(-2).join(".")];
    for (const c of document.cookie.split(";")) {
      const name = c.split("=")[0].trim();
      if (name === "_ga" || name.startsWith("_ga_") || name === "_gid") {
        for (const d of domains) {
          document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ""}`;
        }
      }
    }
  } catch {
    /* ignore */
  }
}

function send(event: string, params: Params) {
  const w = window as unknown as W;
  w.gtag?.("event", event, isDebug() ? { ...params, debug_mode: true } : params);
}

/** Internal pages that must never load or send analytics. */
export function isExcludedPath(path = window.location.pathname): boolean {
  return path === "/battery" || path.startsWith("/battery/");
}

/** Re-enables analytics in this browser (undoes turnOffAnalytics). */
export function turnOnAnalytics(): void {
  try {
    window.localStorage.removeItem(OPT_OUT_KEY);
  } catch {
    /* ignore */
  }
  (window as unknown as W)[`ga-disable-${GA_MEASUREMENT_ID}`] = false;
}

/** ?analytics=off excludes this browser (owner/testing); ?analytics=on restores it. */
export function applyAnalyticsUrlFlag(): void {
  try {
    const v = new URLSearchParams(window.location.search).get("analytics");
    if (v === "off") turnOffAnalytics();
    else if (v === "on") turnOnAnalytics();
  } catch {
    /* ignore */
  }
}

export function initAnalytics(): void {
  applyAnalyticsUrlFlag();
  if (isExcludedPath()) return; // not started: a later normal page may still init
  if (started) return;
  started = true;
  try {
    const w = window as unknown as W;
    if (isAnalyticsOff()) {
      w[`ga-disable-${GA_MEASUREMENT_ID}`] = true;
      return;
    }
    if (w.gtag) return; // never initialise twice
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    document.head.appendChild(s);
    w.dataLayer = w.dataLayer || [];
    w.gtag = function () {
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments);
    };
    w.gtag("js", new Date());
    // page_view is sent manually on every route change (see trackPageView).
    // The embeddable widget runs cookieless: GA stores nothing in the browser
    // (no _ga cookies, no client ID kept), so checks are counted anonymously.
    const cookieless = window.location.pathname.startsWith("/widget");
    w.gtag("config", GA_MEASUREMENT_ID, {
      send_page_view: false,
      ...(cookieless ? { client_storage: "none", anonymize_ip: true } : {}),
      ...(isDebug() ? { debug_mode: true } : {}),
    });
    ready = true;
    for (const [e, p] of queue.splice(0)) send(e, p);
  } catch {
    /* ignore */
  }
}

export function track(event: string, params: Params = {}): void {
  try {
    if (isAnalyticsOff() || isExcludedPath()) return;
    if (ready) send(event, params);
    else if (!started && queue.length < 50) queue.push([event, params]);
  } catch {
    /* ignore */
  }
}

export function trackPageView(): void {
  applyAnalyticsUrlFlag();
  if (isExcludedPath() || isAnalyticsOff()) return;
  if (!started) initAnalytics(); // e.g. first page was /battery
  track("page_view", {
    page_location: window.location.href,
    page_path: window.location.pathname + window.location.search,
    page_title: document.title,
  });
}

/** Keeps the current query string (utm tags etc.) on internal links. */
export function withQuery(pathname: string, search = window.location.search): { pathname: string; search: string } {
  return { pathname, search };
}

/** utm params for links from the embedded widget back to climavar.com. */
export function widgetBacklink(base = "https://climavar.com/"): string {
  let campaign = "unknown";
  try {
    if (document.referrer) campaign = new URL(document.referrer).hostname || "unknown";
  } catch {
    campaign = "unknown";
  }
  const u = new URL(base);
  u.searchParams.set("utm_source", "widget");
  u.searchParams.set("utm_medium", "embed");
  u.searchParams.set("utm_campaign", campaign);
  return u.toString();
}

export function claimVerdict(v: number | "out" | string | null | undefined): string {
  if (v === 0 || v === "in-game") return "in_game";
  if (v === 1 || v === "offside") return "offside";
  if (v === 2 || v === "caution") return "caution";
  return "out_of_game";
}
