import { supabase } from "@/integrations/supabase/client";
import { clientContext } from "@/lib/checkConfig";
import { MAX_UPLOAD_BYTES, type Capabilities, type Modality, type VerifyResponse } from "./types";

const FUNCTION_NAME = "verify-media";

const functionUrl = () =>
  `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${FUNCTION_NAME}`;

const failure = (error: string): VerifyResponse => ({ ok: false, error });

/** Verify a local file (image, video or audio) via multipart upload. */
export async function verifyFile(
  file: File,
  options: { kind?: Modality; provider?: string; signal?: AbortSignal; hash?: string } = {},
): Promise<VerifyResponse> {
  const kind: Modality = options.kind
    ?? (file.type.startsWith("video/") ? "video" : file.type.startsWith("audio/") ? "audio" : "image");

  if (file.size > MAX_UPLOAD_BYTES[kind]) {
    return failure(
      `${kind} must be under ${Math.round(MAX_UPLOAD_BYTES[kind] / 1024 / 1024)} MB`,
    );
  }

  const form = new FormData();
  form.append("file", file);
  form.append("kind", kind);
  if (options.provider) form.append("provider", options.provider);
  // 64-bit perceptual hash computed in the browser, for a backend cache lookup.
  if (options.hash) form.append("phash", options.hash);
  const cc = clientContext();
  if (cc.timezone) form.append("timezone", cc.timezone);
  if (cc.locale) form.append("locale", cc.locale);

  const { data: sessionData } = await supabase.auth.getSession();
  const token =
    sessionData.session?.access_token ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  try {
    const res = await fetch(functionUrl(), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      body: form,
      signal: options.signal,
    });
    const payload = (await res.json().catch(() => null)) as VerifyResponse | null;
    if (!payload) return failure(`Verification failed (HTTP ${res.status})`);
    return payload;
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    return failure((err as Error)?.message || "Unable to reach the verification service.");
  }
}

/** Verify a single remote media URL, or a page (optionally a specific item on it). */
export async function verifyUrl(
  url: string,
  options: { kind?: Modality; provider?: string; mediaUrl?: string; signal?: AbortSignal } = {},
): Promise<VerifyResponse> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token =
    sessionData.session?.access_token ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  try {
    const res = await fetch(functionUrl(), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url,
        mediaUrl: options.mediaUrl,
        kind: options.kind,
        provider: options.provider,
        ...clientContext(),
      }),
      signal: options.signal,
    });
    const payload = (await res.json().catch(() => null)) as VerifyResponse | null;
    if (!payload) return failure(`Verification failed (HTTP ${res.status})`);
    return payload;
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    return failure((err as Error)?.message || "Unable to reach the verification service.");
  }
}

/** Verify several media URLs found on a page (extension flow). */
export async function verifyPageMedia(
  urls: string[],
  options: { kind?: Modality; mediaUrl?: string; signal?: AbortSignal } = {},
): Promise<VerifyResponse[]> {
  const unique = Array.from(new Set(urls.filter(Boolean))).slice(0, 8);
  if (unique.length === 0) return [];
  return Promise.all(unique.map((url) => verifyUrl(url, options)));
}


/** Ask the deployment what it can actually detect. Null = unknown. */
export async function fetchCapabilities(): Promise<Capabilities | null> {
  const { data, error } = await supabase.functions.invoke<VerifyResponse>(FUNCTION_NAME, {
    body: { action: "capabilities" },
  });
  if (error || !data || !("capabilities" in data)) return null;
  return data.capabilities ?? null;
}
