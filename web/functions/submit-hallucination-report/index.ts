import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const DAILY_REPORT_LIMIT = 20;

const bodySchema = z.object({
  user_text: z.string().trim().min(1).max(1000),
  llm_response: z.string().max(5000).nullable().optional(),
  reference_list: z.any().optional(),
  misclassification: z.number().int().nullable().optional(),
  user_classification: z.string().trim().min(1).max(50),
  result_type: z.string().trim().min(1).max(50),
});

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseServiceKey) {
    console.error('Supabase credentials not configured');
    return new Response(
      JSON.stringify({ error: 'Service not configured' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
                     req.headers.get('cf-connecting-ip') ||
                     'unknown';

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const { count, error: countError } = await supabase
      .from('hallucination_reports')
      .select('*', { count: 'exact', head: true })
      .eq('client_ip', clientIp)
      .gte('created_at', today.toISOString());

    if (!countError && count !== null && count >= DAILY_REPORT_LIMIT) {
      return new Response(
        JSON.stringify({ error: 'Daily report limit reached. Please try again tomorrow.' }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ error: 'Invalid input' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Limit reference_list size
    let referenceList = parsed.data.reference_list ?? null;
    if (referenceList !== null) {
      const serialized = JSON.stringify(referenceList);
      if (serialized.length > 10000) {
        return new Response(
          JSON.stringify({ error: 'References too large' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // Try to associate authenticated user if a valid JWT is provided
    let userId: string | null = null;
    const authHeader = req.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      try {
        const { data } = await supabase.auth.getUser(token);
        userId = data.user?.id ?? null;
      } catch (_) {
        userId = null;
      }
    }

    const { error: insertError } = await supabase.from('hallucination_reports').insert({
      user_id: userId,
      user_text: parsed.data.user_text,
      llm_response: parsed.data.llm_response ?? null,
      reference_list: referenceList,
      misclassification: parsed.data.misclassification ?? null,
      user_classification: parsed.data.user_classification,
      result_type: parsed.data.result_type,
      client_ip: clientIp,
    });

    if (insertError) {
      console.error('Insert failed:', insertError);
      return new Response(
        JSON.stringify({ error: 'Failed to submit report' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('submit-hallucination-report error:', error);
    return new Response(
      JSON.stringify({ error: 'An unexpected error occurred. Please try again.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
