import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS_HEADERS, jsonResponse, requireAdminOrCron } from "../_shared/checkins/auth.ts";
import { isTestMode } from "../_shared/checkins/dates.ts";
import { sisuFetch } from "../_shared/checkins/sisu.ts";
import type { CheckinSettings } from "../_shared/checkins/types.ts";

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
  const auth = await requireAdminOrCron(req, supabase, { allowCron: false });
  if (!auth.ok) return auth.response;

  const { data: settingsRow } = await supabase
    .from("checkin_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  const settings = settingsRow as CheckinSettings | null;

  const checks: Record<string, unknown> = {
    checked_at: new Date().toISOString(),
  };

  // 1. SISU API check
  const sisuKey = (Deno.env.get("SISU_API_KEY") || "").trim();
  if (!sisuKey) {
    checks.sisu = { ok: false, status: "not_configured", detail: "SISU_API_KEY secret is not set" };
  } else {
    try {
      const ping = await sisuFetch<{ status?: string }>("/v1/ping-test");
      checks.sisu = { ok: true, status: ping.status || "OK" };
    } catch (err) {
      checks.sisu = {
        ok: false,
        status: "error",
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // 2. Anthropic API check (AI reply reader)
  const anthropicKey = (Deno.env.get("ANTHROPIC_API_KEY") || "").trim();
  if (!anthropicKey) {
    checks.anthropic = {
      ok: false,
      status: "not_configured",
      detail: "ANTHROPIC_API_KEY secret is not set",
    };
  } else {
    try {
      const res = await fetch("https://api.anthropic.com/v1/models?limit=100", {
        headers: {
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01",
        },
      });
      if (res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          data?: Array<{ id: string }>;
        };
        const modelIds = (body.data || []).map((m) => m.id);
        const configuredModel = settings?.claude_model || "claude-sonnet-5-5";
        checks.anthropic = {
          ok: true,
          status: "OK",
          configured_model: configuredModel,
          model_found_in_list: modelIds.includes(configuredModel),
        };
      } else {
        const errText = await res.text().catch(() => "");
        checks.anthropic = {
          ok: false,
          status: `HTTP ${res.status}`,
          detail: errText.slice(0, 200),
        };
      }
    } catch (err) {
      checks.anthropic = {
        ok: false,
        status: "error",
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // 3. Follow Up Boss API check (optional enrichment)
  const fubKey = (Deno.env.get("FUB_API_KEY") || Deno.env.get("FUB") || "").trim();
  if (!fubKey) {
    checks.fub = {
      ok: false,
      status: "not_configured",
      detail: "FUB_API_KEY not set (optional — appointments will fall back to appt_date = unknown)",
    };
  } else {
    try {
      const res = await fetch("https://api.followupboss.com/v1/users?limit=1", {
        headers: {
          Authorization: `Basic ${btoa(`${fubKey}:`)}`,
          "X-System": "MSREG-Hub-Checkins",
        },
      });
      checks.fub = res.ok
        ? { ok: true, status: "OK" }
        : { ok: false, status: `HTTP ${res.status}` };
    } catch (err) {
      checks.fub = {
        ok: false,
        status: "error",
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // 4. Twilio configuration check (read-only account check if creds present — never sends SMS)
  const twilioSid = (Deno.env.get("TWILIO_ACCOUNT_SID") || "").trim();
  const twilioToken = (Deno.env.get("TWILIO_AUTH_TOKEN") || "").trim();
  const twilioMsSid = (Deno.env.get("TWILIO_MESSAGING_SERVICE_SID") || "").trim();
  const testPhone = (Deno.env.get("TEST_PHONE") || "").trim();

  let twilioAccountCheck = "not_configured";
  let twilioAccountOk = false;
  if (twilioSid && twilioToken) {
    try {
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}.json`,
        {
          headers: {
            Authorization: `Basic ${btoa(`${twilioSid}:${twilioToken}`)}`,
          },
        },
      );
      if (res.ok) {
        const acct = (await res.json().catch(() => ({}))) as { status?: string };
        twilioAccountOk = true;
        twilioAccountCheck = acct.status ? `OK (${acct.status})` : "OK";
      } else {
        twilioAccountCheck = `HTTP ${res.status}`;
      }
    } catch (err) {
      twilioAccountCheck = err instanceof Error ? err.message : String(err);
    }
  }

  checks.twilio = {
    ok: twilioAccountOk && Boolean(twilioMsSid),
    account_status: twilioAccountCheck,
    account_sid_set: Boolean(twilioSid),
    auth_token_set: Boolean(twilioToken),
    messaging_service_sid_set: Boolean(twilioMsSid),
    send_ready: Boolean(twilioSid && twilioToken && twilioMsSid),
    test_phone_set: Boolean(testPhone),
  };

  // 5. Runtime settings summary
  checks.settings = settings
    ? {
        watcher_mode: settings.watcher_mode,
        test_mode: isTestMode(settings.allowed_client_ids),
        allowed_client_ids: settings.allowed_client_ids,
        sisu_team_id: settings.sisu_team_id,
        sisu_admin_agent_id: settings.sisu_admin_agent_id,
        claude_model: settings.claude_model,
        checkin_after_days: settings.checkin_after_days,
        checkin_max_age_days: settings.checkin_max_age_days,
        last_scan_at: settings.last_scan_at,
      }
    : null;

  return jsonResponse(checks);
});
