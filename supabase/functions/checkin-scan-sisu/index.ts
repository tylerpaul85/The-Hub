import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS_HEADERS, jsonResponse, requireAdminOrCron } from "../_shared/checkins/auth.ts";
import { isTestMode, localParts } from "../_shared/checkins/dates.ts";
import { loadSettings, scanSisu, writeLog } from "../_shared/checkins/reply-handler.ts";
import { syncRosterFromHub } from "../_shared/checkins/roster.ts";
import { getSisuAgents } from "../_shared/checkins/sisu.ts";
import type { WatcherMode } from "../_shared/checkins/types.ts";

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
          source?: string;
          ignore_hours?: boolean;
          force_scan?: boolean;
          dry_run?: boolean;
          sync_roster_only?: boolean;
        })
      : {};

  try {
    const settings = await loadSettings(supabase);
    const isCron = body.source === "cron" || auth.actor === "cron";

    if (body.sync_roster_only === true) {
      const sisuAgents = await getSisuAgents(settings.sisu_team_id);
      const { report } = await syncRosterFromHub(supabase, settings, sisuAgents);
      await writeLog(supabase, {
        action: "roster_sync",
        payload: {
          matched: report.matched,
          consented: report.consented,
          sisu_agents_not_in_hub: report.sisu_agents_not_in_hub.length,
        },
      });
      return jsonResponse({ ok: true, roster: report });
    }

    const effectiveMode: WatcherMode = body.dry_run === true ? "dry" : settings.watcher_mode;
    const testMode = isTestMode(settings.allowed_client_ids);
    const now = new Date();
    const local = localParts(settings.tz_name, now);
    const localTimeStr = `${local.date} ${String(local.hour).padStart(2, "0")}:${String(
      local.minute,
    ).padStart(2, "0")}`;

    if (effectiveMode === "off" && !body.dry_run) {
      return jsonResponse({
        mode: effectiveMode,
        test_mode: testMode,
        local_time: localTimeStr,
        skipped: "watcher_mode is off",
      });
    }

    const scanStart = Number(settings.scan_start_hour ?? 8);
    const endHour = Number(settings.send_end_hour ?? 20);
    const scanHours = local.hour >= scanStart && local.hour < endHour;
    const ignoreHours = body.ignore_hours === true || !isCron;

    if (!scanHours && !ignoreHours) {
      return jsonResponse({
        mode: effectiveMode,
        test_mode: testMode,
        local_time: localTimeStr,
        skipped: `outside hours (${scanStart}:00-${endHour}:00 ${settings.tz_name})`,
      });
    }

    const res = await scanSisu(supabase, settings, effectiveMode, local, auth.actor);
    return jsonResponse({
      ok: true,
      local_time: localTimeStr,
      roster: res.roster,
      scan: res.report,
    });
  } catch (err) {
    console.error("checkin-scan-sisu failed", err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : String(err) },
      500,
    );
  }
});
