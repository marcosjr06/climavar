import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MEDIA = new Set(["image", "video", "audio"]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const validDate = (s: string) =>
  DATE_RE.test(s) && !isNaN(Date.parse(`${s}T00:00:00Z`)) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const url = new URL(req.url);
  const start = url.searchParams.get("start") || "2025-01-01";
  const end = url.searchParams.get("end") || new Date().toISOString().slice(0, 10);
  if (!validDate(start) || !validDate(end)) {
    return json({ error: "start and end must be valid YYYY-MM-DD dates" }, 400);
  }
  if (start > end) return json({ error: "start must not be after end" }, 400);

  const endExclusive = new Date(`${end}T00:00:00Z`);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const text = new Map<string, number>();
  const media = new Map<string, number>();
  const PAGE = 1000;

  try {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("user_checks")
        .select("country_code, check_type")
        .eq("is_test", false)
        .gte("created_at", `${start}T00:00:00Z`)
        .lt("created_at", endExclusive.toISOString())
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw error;
      for (const r of data ?? []) {
        const code = (r.country_code ?? "").trim().toUpperCase() || "Unknown";
        const bucket = r.check_type === "text" ? text : MEDIA.has(r.check_type) ? media : null;
        if (bucket) bucket.set(code, (bucket.get(code) ?? 0) + 1);
      }
      if (!data || data.length < PAGE) break;
    }
  } catch (e) {
    console.error("checks-by-country query failed", (e as Error)?.message);
    return json({ error: "Query failed" }, 500);
  }

  const toList = (m: Map<string, number>) =>
    [...m].map(([code, value]) => ({ code, value })).sort((a, b) => b.value - a.value);

  return json({ start, end, text: toList(text), media: toList(media) });
});
