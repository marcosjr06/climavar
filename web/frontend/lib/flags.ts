// Features still under review run only on preview/localhost, never on the live site.
export function isPreviewHost(): boolean {
  try {
    const h = window.location.hostname;
    return h === "localhost" || h === "127.0.0.1" || h.includes("id-preview--") || h.endsWith(".lovableproject.com");
  } catch {
    return false;
  }
}
export const SHOW_ARABIC = true;
export const MEDIA_TRIMMING_ENABLED = isPreviewHost();
export const SHOW_BATTERY = isPreviewHost();
