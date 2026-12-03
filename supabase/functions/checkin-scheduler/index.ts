import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS_HEADERS, jsonResponse, requireAdminOrCron } from "../_shared/checkins/auth.ts";
import { runSchedule } from "../_shared/checkins/reply-handler.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !supabaseServiceKey) {
    return jsonResponse({ error: "Missing Supabase environment variables" }, 500);
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);
  const auth = await requireAdminOrCron(req, supabase, { allowCron: true });
  if (!auth.ok) return auth.response;

  const body =
    req.method === "POST"
      ? ((await req.json().catch(() => ({}))) as {
          force_scan?: boolean;
          ignore_hours?: boolean;
          source?: string;
        })
      : {};

  try {
    const result = await runSchedule(supabase, {
      forceScan: body.force_scan === true,
      ignoreHours: body.ignore_hours === true,
      actor: auth.actor,
    });
    return jsonResponse({ ok: true, ...result });
  } catch (err) {
    console.error("checkin-scheduler failed", err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : String(err) },
      500,
    );
  }
});
