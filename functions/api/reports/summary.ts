import { createClient } from '@supabase/supabase-js';

interface Env {
  VITE_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export const onRequest: any = async (context: {
  request: Request;
  env: Env;
}) => {
  // 1. Handle CORS Preflight
  if (context.request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400',
      },
    });
  }

  const corsHeaders = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  };

  try {
    // 2. Extract Authorization Header
    const authHeader = context.request.headers.get('Authorization');
    
    // Fallback to process.env if env is empty (for some environments)
    const supabaseUrl = context.env.VITE_SUPABASE_URL || (typeof process !== 'undefined' ? process.env?.VITE_SUPABASE_URL : '');
    const serviceRoleKey = context.env.SUPABASE_SERVICE_ROLE_KEY || (typeof process !== 'undefined' ? process.env?.SUPABASE_SERVICE_ROLE_KEY : '');

    if (!serviceRoleKey) {
      return new Response(
        JSON.stringify({
          error: 'Configuration Error: SUPABASE_SERVICE_ROLE_KEY is not configured on the server.',
        }),
        { status: 500, headers: corsHeaders }
      );
    }

    if (!supabaseUrl) {
      return new Response(
        JSON.stringify({
          error: 'Configuration Error: VITE_SUPABASE_URL is not configured.',
        }),
        { status: 500, headers: corsHeaders }
      );
    }

    // 3. Verify Bearer Token
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({
          error: 'Unauthorized: Missing or invalid Authorization header. Expecting Bearer token.',
        }),
        { status: 401, headers: corsHeaders }
      );
    }

    const providedToken = authHeader.substring(7).trim();
    if (providedToken !== serviceRoleKey) {
      return new Response(
        JSON.stringify({
          error: 'Unauthorized: Invalid SUPABASE_SERVICE_ROLE_KEY.',
        }),
        { status: 401, headers: corsHeaders }
      );
    }

    // 4. Initialize Supabase Client with Admin/Service Role Key
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // 5. Query Contacts with Join on Missions
    const { data: contacts, error: contactsError } = await supabase
      .from('contacts')
      .select(`
        id,
        status,
        mission_id,
        missions (
          id,
          name
        )
      `);

    if (contactsError) {
      return new Response(
        JSON.stringify({
          error: 'Database query failed',
          details: contactsError.message,
        }),
        { status: 500, headers: corsHeaders }
      );
    }

    // 6. Aggregate Data by Mission
    // We will group contacts in memory
    const summaryMap = new Map<string, {
      mission_id: string;
      mission_name: string;
      total_contacts: number;
      status_counts: {
        novo: number;
        acompanhamento: number;
        engajado: number;
        perdido: number;
      };
    }>();

    for (const contact of (contacts || [])) {
      // Safely extract mission details
      const missionId = contact.mission_id || 'unassigned';
      const missionName = (contact.missions && typeof contact.missions === 'object' && 'name' in contact.missions)
        ? (contact.missions as any).name
        : (missionId === 'unassigned' ? 'Sem Missão Vinculada' : 'Missão ID: ' + missionId);

      // Normalize status
      let rawStatus = (contact.status || 'novo').toLowerCase().trim();
      let statusKey: 'novo' | 'acompanhamento' | 'engajado' | 'perdido' = 'novo';
      if (rawStatus === 'acompanhamento') statusKey = 'acompanhamento';
      else if (rawStatus === 'engajado') statusKey = 'engajado';
      else if (rawStatus === 'perdido') statusKey = 'perdido';

      if (!summaryMap.has(missionId)) {
        summaryMap.set(missionId, {
          mission_id: missionId,
          mission_name: missionName,
          total_contacts: 0,
          status_counts: {
            novo: 0,
            acompanhamento: 0,
            engajado: 0,
            perdido: 0,
          },
        });
      }

      const summary = summaryMap.get(missionId)!;
      summary.total_contacts += 1;
      summary.status_counts[statusKey] += 1;
    }

    // 7. Calculate Engagement Rates and Format Results
    const report = Array.from(summaryMap.values()).map((summary) => {
      const engagement_rate = summary.total_contacts > 0
        ? parseFloat((summary.status_counts.engajado / summary.total_contacts).toFixed(4))
        : 0.0;

      return {
        mission_id: summary.mission_id,
        mission_name: summary.mission_name,
        total_contacts: summary.total_contacts,
        status_counts: summary.status_counts,
        engagement_rate: engagement_rate,
      };
    });

    // 8. Return Aggregated Report
    return new Response(
      JSON.stringify({
        success: true,
        generated_at: new Date().toISOString(),
        data: report,
      }),
      { status: 200, headers: corsHeaders }
    );

  } catch (err: any) {
    return new Response(
      JSON.stringify({
        error: 'Internal Server Error',
        message: err?.message || String(err),
      }),
      { status: 500, headers: corsHeaders }
    );
  }
};
