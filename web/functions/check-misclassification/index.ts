import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Input validation schema
const textSchema = z.string()
  .trim()
  .min(1, 'Text is required')
  .max(300, 'Text must be 300 characters or less');

const tagSchema = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9._:-]+$/);
const cleanTag = (v: unknown): string | null => {
  const r = tagSchema.safeParse(v);
  return r.success ? r.data : null;
};

// Bare referring domain only — never a full URL.
const domainSchema = z.string().trim().toLowerCase().max(253).regex(/^[a-z0-9.-]+\.[a-z]{2,}$/);
const cleanDomain = (v: unknown): string | null => {
  const r = domainSchema.safeParse(v);
  return r.success ? r.data : null;
};

// Visitor's expectation before the verdict. 'skipped' means they saw the
// question and chose Skip; null means the question was ignored.
const HUNCHES = ['probably_true', 'not_sure', 'probably_false', 'skipped'] as const;
const cleanHunch = (v: unknown): string | null =>
  typeof v === 'string' && (HUNCHES as readonly string[]).includes(v) ? v : null;

const DAILY_RATE_LIMIT = 50;

// Stable tokens for the card the user saw (same mapping the UI uses). Display
// names live in the i18n layer only.
const CARD_BY_VERDICT: Record<number, string> = { 0: 'green', 1: 'red', 2: 'yellow' };
const OUT_OF_GAME = 'refused';

const LANG_MAP: Record<string, string> = {
  en: 'english', pt: 'portuguese', es: 'spanish',
  english: 'english', portuguese: 'portuguese', spanish: 'spanish',
  ar: 'arabic', arabic: 'arabic',
  tr: 'turkish', turkish: 'turkish',
};

// Compact IANA timezone -> ISO country map. Unmapped zones fall back to the
// locale region subtag; the raw timezone is always stored for later SQL fixes.
const TZ_COUNTRY: Record<string, string> = {
  // Europe
  'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Lisbon': 'PT', 'Atlantic/Madeira': 'PT',
  'Atlantic/Azores': 'PT', 'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES', 'Africa/Ceuta': 'ES',
  'Europe/Paris': 'FR', 'Europe/Brussels': 'BE', 'Europe/Amsterdam': 'NL', 'Europe/Luxembourg': 'LU',
  'Europe/Berlin': 'DE', 'Europe/Zurich': 'CH', 'Europe/Vienna': 'AT', 'Europe/Rome': 'IT',
  'Europe/Copenhagen': 'DK', 'Europe/Oslo': 'NO', 'Europe/Stockholm': 'SE', 'Europe/Helsinki': 'FI',
  'Atlantic/Reykjavik': 'IS', 'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ', 'Europe/Bratislava': 'SK',
  'Europe/Budapest': 'HU', 'Europe/Ljubljana': 'SI', 'Europe/Zagreb': 'HR', 'Europe/Belgrade': 'RS',
  'Europe/Bucharest': 'RO', 'Europe/Sofia': 'BG', 'Europe/Athens': 'GR', 'Europe/Istanbul': 'TR',
  'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA', 'Europe/Vilnius': 'LT', 'Europe/Riga': 'LV',
  'Europe/Tallinn': 'EE', 'Europe/Moscow': 'RU', 'Europe/Malta': 'MT', 'Asia/Nicosia': 'CY',
  'Europe/Chisinau': 'MD', 'Europe/Minsk': 'BY',
  // Americas
  'America/Sao_Paulo': 'BR', 'America/Fortaleza': 'BR', 'America/Recife': 'BR', 'America/Bahia': 'BR',
  'America/Belem': 'BR', 'America/Manaus': 'BR', 'America/Cuiaba': 'BR', 'America/Campo_Grande': 'BR',
  'America/Porto_Velho': 'BR', 'America/Boa_Vista': 'BR', 'America/Rio_Branco': 'BR',
  'America/Maceio': 'BR', 'America/Araguaina': 'BR', 'America/Santarem': 'BR', 'America/Noronha': 'BR',
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Phoenix': 'US',
  'America/Los_Angeles': 'US', 'America/Anchorage': 'US', 'America/Detroit': 'US', 'Pacific/Honolulu': 'US',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA',
  'America/Halifax': 'CA', 'America/St_Johns': 'CA',
  'America/Mexico_City': 'MX', 'America/Monterrey': 'MX', 'America/Cancun': 'MX', 'America/Tijuana': 'MX',
  'America/Guatemala': 'GT', 'America/El_Salvador': 'SV', 'America/Tegucigalpa': 'HN',
  'America/Managua': 'NI', 'America/Costa_Rica': 'CR', 'America/Panama': 'PA', 'America/Havana': 'CU',
  'America/Santo_Domingo': 'DO', 'America/Puerto_Rico': 'PR', 'America/Bogota': 'CO',
  'America/Caracas': 'VE', 'America/Guayaquil': 'EC', 'America/Lima': 'PE', 'America/La_Paz': 'BO',
  'America/Santiago': 'CL', 'America/Argentina/Buenos_Aires': 'AR', 'America/Buenos_Aires': 'AR',
  'America/Argentina/Cordoba': 'AR', 'America/Argentina/Mendoza': 'AR', 'America/Montevideo': 'UY',
  'America/Asuncion': 'PY',
  // Middle East
  'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Qatar': 'QA', 'Asia/Bahrain': 'BH', 'Asia/Kuwait': 'KW',
  'Asia/Muscat': 'OM', 'Asia/Baghdad': 'IQ', 'Asia/Tehran': 'IR', 'Asia/Amman': 'JO', 'Asia/Beirut': 'LB',
  'Asia/Damascus': 'SY', 'Asia/Jerusalem': 'IL', 'Asia/Gaza': 'PS', 'Asia/Hebron': 'PS', 'Africa/Cairo': 'EG',
  'Asia/Baku': 'AZ', 'Asia/Tbilisi': 'GE', 'Asia/Yerevan': 'AM',
  // Asia
  'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD',
  'Asia/Kathmandu': 'NP', 'Asia/Colombo': 'LK', 'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY',
  'Asia/Jakarta': 'ID', 'Asia/Manila': 'PH', 'Asia/Bangkok': 'TH', 'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Hong_Kong': 'HK', 'Asia/Shanghai': 'CN', 'Asia/Taipei': 'TW', 'Asia/Seoul': 'KR',
  'Asia/Tokyo': 'JP', 'Asia/Almaty': 'KZ', 'Asia/Tashkent': 'UZ',
  // Africa
  'Africa/Johannesburg': 'ZA', 'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE',
  'Africa/Accra': 'GH', 'Africa/Abidjan': 'CI', 'Africa/Addis_Ababa': 'ET',
  'Africa/Dar_es_Salaam': 'TZ', 'Africa/Kampala': 'UG', 'Africa/Kigali': 'RW',
  'Africa/Khartoum': 'SD', 'Africa/Casablanca': 'MA', 'Africa/Algiers': 'DZ',
  'Africa/Tunis': 'TN', 'Africa/Tripoli': 'LY', 'Africa/Dakar': 'SN',
  'Africa/Bamako': 'ML', 'Africa/Ouagadougou': 'BF', 'Africa/Niamey': 'NE',
  'Africa/Kinshasa': 'CD', 'Africa/Luanda': 'AO', 'Africa/Maputo': 'MZ',
  'Africa/Harare': 'ZW', 'Africa/Lusaka': 'ZM', 'Africa/Blantyre': 'MW',
  'Africa/Gaborone': 'BW', 'Africa/Windhoek': 'NA', 'Africa/Douala': 'CM',
  'Africa/Libreville': 'GA', 'Africa/Brazzaville': 'CG', 'Africa/Mogadishu': 'SO',
  'Africa/Djibouti': 'DJ', 'Africa/Antananarivo': 'MG',
  'Africa/Port_Louis': 'MU', 'Indian/Mauritius': 'MU', // Mauritius is Indian/* in IANA
  // Oceania
  'Pacific/Auckland': 'NZ', 'Pacific/Fiji': 'FJ', 'Pacific/Port_Moresby': 'PG',
  'Pacific/Guam': 'GU', 'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU', 'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU',
  'Australia/Darwin': 'AU', 'Australia/Hobart': 'AU',
};

const cleanClientStr = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

function deriveCountry(tz: string | null, locale: string | null): { code: string | null; source: string | null } {
  // Timezone present but unmapped: leave country null so the gap stays visible
  // in the data (raw timezone is always stored) — never guess from language.
  if (tz) {
    if (TZ_COUNTRY[tz]) return { code: TZ_COUNTRY[tz], source: 'timezone' };
    return { code: null, source: null };
  }
  // Timezone absent entirely: fall back to the locale region subtag.
  if (locale) {
    const region = locale.replace(/_/g, '-').split('-').slice(1).find((p) => /^[A-Za-z]{2}$/.test(p));
    if (region) return { code: region.toUpperCase(), source: 'locale' };
  }
  return { code: null, source: null };
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Built-in gte-small (384 dims). Created lazily; null if unavailable in this runtime.
// deno-lint-ignore no-explicit-any
let embedSession: any = undefined;
async function embed(text: string): Promise<string | null> {
  try {
    if (embedSession === undefined) {
      // deno-lint-ignore no-explicit-any
      const ai = (globalThis as any).Supabase?.ai;
      embedSession = ai?.Session ? new ai.Session('gte-small') : null;
      if (!embedSession) console.warn('[check] gte-small embedding model unavailable in this runtime');
    }
    if (!embedSession) return null;
    const out = await embedSession.run(text, { mean_pool: true, normalize: true });
    const arr = Array.from(out as ArrayLike<number>);
    if (arr.length !== 384) {
      console.warn('[check] unexpected embedding length', arr.length);
      return null;
    }
    return `[${arr.join(',')}]`;
  } catch (e) {
    console.warn('[check] embedding failed:', (e as Error)?.message ?? 'unknown');
    return null;
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const salt = Deno.env.get('CHECK_IP_SALT');

  if (!supabaseUrl || !supabaseServiceKey || !salt) {
    console.error('Service configuration missing');
    return json({ error: 'Service not configured' }, 500);
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    // Submission-to-verdict timing, measured here because the checks table is
    // service-role only and the client cannot patch the row afterwards.
    const startedAt = Date.now();
    const body = await req.json();
    const { text, language } = body ?? {};

    // Raw IP is used only transiently to derive the hash; never stored or logged.
    const rawIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('cf-connecting-ip') || 'unknown';
    const ipHash = await sha256Hex(rawIp + salt);
    const clientTimezone = cleanClientStr(body?.timezone, 64);
    const clientLocale = cleanClientStr(body?.locale, 35);
    const derived = deriveCountry(clientTimezone, clientLocale);
    const userAgent = req.headers.get('user-agent') || 'unknown';

    const languageRequested = typeof language === 'string' && language.trim()
      ? language.trim().toLowerCase().slice(0, 32)
      : 'en';
    const languageServed = LANG_MAP[languageRequested] ?? null;

    const base = {
      ip_hash: ipHash,
      country_code: derived.code,
      country_source: derived.source,
      client_timezone: clientTimezone,
      client_locale: clientLocale,
      user_agent: userAgent,
      source: cleanTag(body?.source) ?? 'web',
      partner_id: cleanTag(body?.partner_id),
      campaign_tag: cleanTag(body?.campaign_tag),
      referrer_domain: cleanDomain(body?.referrer_domain),
      hunch: cleanHunch(body?.hunch),
      language_requested: languageRequested,
      language_served: languageServed,
      is_test: body?.is_test === true,
    };

    // Rate limit by hashed IP
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const { count, error: countError } = await supabase
      .from('user_checks')
      .select('*', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .gte('created_at', today.toISOString());

    if (countError) {
      console.error('Rate limit check failed:', countError.message);
    } else if (count !== null && count >= DAILY_RATE_LIMIT) {
      console.log('Rate limit exceeded');
      return json({
        error: 'rate_limit_exceeded',
        message: 'Daily limit of 20 checks reached. Please try again tomorrow.',
      }, 429);
    }

    const validationResult = textSchema.safeParse(text);
    if (!validationResult.success) {
      const errorMessage = validationResult.error.errors[0]?.message || 'Invalid input';
      return json({ error: errorMessage }, 400);
    }
    const validatedText = validationResult.data;

    const embeddingPromise = embed(validatedText);

    const record = async (fields: Record<string, unknown>) => {
      try {
        const embedding = await embeddingPromise;
        const { error } = await supabase.from('user_checks').insert({
          ...base,
          user_text: validatedText,
          embedding,
          latency_ms: Date.now() - startedAt,
          ...fields,
        });
        if (error) console.error('Failed to store check:', error.message);
      } catch (e) {
        console.error('Failed to store check:', (e as Error)?.message ?? 'unknown');
      }
    };

    // Unsupported language: refuse, never silently substitute English.
    if (!languageServed) {
      await record({ refused: true, refusal_reason: 'unsupported_language', result_type: OUT_OF_GAME });
      return json({
        error: `The language "${languageRequested}" is not supported yet. Supported languages: English, Portuguese, Spanish, Arabic.`,
        code: 'UNSUPPORTED_LANGUAGE',
        out_of_scope: true,
      });
    }

    const token = Deno.env.get('CLIMAVAR_API_TOKEN');
    if (!token) {
      console.error('CLIMAVAR_API_TOKEN is not set');
      await record({ refused: true, refusal_reason: 'provider_unavailable' });
      return json({ error: 'API token not configured' }, 500);
    }

    console.log('API call', {
      textLength: validatedText.length,
      timestamp: new Date().toISOString(),
      dailyCount: (count || 0) + 1,
    });

    let response: Response;
    try {
      response = await fetch(
        'https://climavarapi-production.up.railway.app/api/misclassifications/check-misclassification/',
        {
          method: 'POST',
          headers: { 'Authorization': `Token ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: validatedText, language: languageServed }),
          signal: AbortSignal.timeout(120000),
        },
      );
    } catch (e) {
      console.error('ClimaVAR API unreachable:', (e as Error)?.name ?? 'unknown');
      await record({ refused: true, refusal_reason: 'provider_unavailable' });
      return json({ error: 'Service temporarily unavailable. Please try again later.' }, 503);
    }

    if (!response.ok) {
      const errorText = await response.text();
      console.error('ClimaVAR API error:', response.status);

      let upstreamMessage = '';
      try {
        const parsed = JSON.parse(errorText);
        upstreamMessage = parsed.message || parsed.error || '';
      } catch {
        upstreamMessage = errorText;
      }

      const lower = upstreamMessage.toLowerCase();
      const isClimateRelated = lower.includes('climate') && (lower.includes('related') || lower.includes('topic') || lower.includes('keyword'));
      const isLanguageIssue = lower.includes('unsupported') || lower.includes('language') || lower.includes('translation');

      if (response.status === 400 && (isClimateRelated || isLanguageIssue)) {
        await record({
          refused: true,
          refusal_reason: isClimateRelated ? 'out_of_scope' : 'unsupported_language',
          result_type: OUT_OF_GAME,
        });
        return json({ error: upstreamMessage, out_of_scope: true });
      }

      await record({
        refused: true,
        refusal_reason: response.status >= 500 ? 'provider_unavailable' : 'provider_rejected',
      });
      const safeStatus = response.status >= 500 ? 503 : 400;
      const safeMessage = response.status >= 500
        ? 'Service temporarily unavailable. Please try again later.'
        : 'Unable to process your request. Please try again.';
      return json({ error: safeMessage }, safeStatus);
    }

    const data = await response.json();
    console.log('API response received', { status: response.status, timestamp: new Date().toISOString() });

    // Upstream keys observed: llm_response, misinformation, references, source.
    const llmResponse = data.llm_response ?? data.explanation ?? null;
    const references = Array.isArray(data.references) ? data.references : null;
    const modelUsed = data.model ?? data.model_used ?? data.source ?? null;
    const misclass = typeof data.misinformation === 'number'
      ? data.misinformation
      : (typeof data.misclassification === 'number' ? data.misclassification : null);

    // Card shown to the user: derived exactly as the UI does from `misinformation`.
    const resultType = typeof data.misinformation !== 'undefined'
      ? (CARD_BY_VERDICT[data.misinformation as number] ?? OUT_OF_GAME)
      : null;
    const referencesCount = references ? references.length : 0;
    // Expected primary model comes from PRIMARY_MODEL_NAME (read per request, so
    // setting it needs no redeploy). While unset, record model_used at info only.
    const primaryModel = Deno.env.get('PRIMARY_MODEL_NAME')?.trim();
    if (!primaryModel) {
      console.info('[check] model_used =', JSON.stringify(modelUsed));
    } else if (modelUsed !== primaryModel) {
      console.warn('[check] answer not from primary model; model_used =', JSON.stringify(modelUsed));
    }
    // User-facing warning only when the upstream answered from its backup model.
    // An empty references list is normal and does not trigger it.
    const degraded = typeof data.source === 'string' && data.source.trim().toLowerCase() === 'backup';

    const missing: string[] = [];
    if (llmResponse === null) missing.push('llm_response');
    if (references === null) missing.push('references');
    if (modelUsed === null) missing.push('model/source');
    if (misclass === null) missing.push('misinformation');
    if (missing.length) console.warn('[check] upstream response missing expected keys:', missing.join(','));

    await record({
      result_type: resultType,
      llm_response: llmResponse,
      reference_list: references,
      references_count: references ? references.length : null,
      model_used: typeof modelUsed === 'string' ? modelUsed : (modelUsed == null ? null : String(modelUsed)),
      misclassification: misclass ?? 0,
    });

    return json({ ...data, degraded });
  } catch (error) {
    console.error('Error in check-misclassification function:', (error as Error)?.message ?? 'unknown');
    return json({ error: 'An unexpected error occurred. Please try again.' }, 500);
  }
});
