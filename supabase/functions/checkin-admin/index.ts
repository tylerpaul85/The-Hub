import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS_HEADERS, jsonResponse, requireAdminOrCron } from "../_shared/checkins/auth.ts";
import { readReplyWithClaude } from "../_shared/checkins/claude.ts";
import {
  addDays,
  eveningOf,
  isoDate,
  isTestMode,
  normalizePhone,
  shortDate,
  todayInfo,
} from "../_shared/checkins/dates.ts";
import { checkinMessage, withOptOutNotice } from "../_shared/checkins/messages.ts";
import {
  getOpenPendingForPhone,
  handleReply,
  loadSettings,
  makeActive,
  recordMessage,
  runSchedule,
  writeLog,
} from "../_shared/checkins/reply-handler.ts";
import {
  DEFAULT_REPLY_TESTS,
  evaluateTestCase,
  type ReplyTestCase,
} from "../_shared/checkins/reply-tests.ts";
import { getSisuAgents, getSisuClient } from "../_shared/checkins/sisu.ts";
import { sendSms } from "../_shared/checkins/twilio.ts";
import type { CheckinPendingRow } from "../_shared/checkins/types.ts";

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

  const body = (await req.json().catch(() => ({}))) as Record<string, any>;
  const action = String(body.action || "");

  try {
    // 1. SIMULATE REPLY (dry_run defaults to true)
    if (action === "simulate") {
      const text = String(body.text || "").trim();
      if (!text) return jsonResponse({ error: "Reply text is required" }, 400);

      const dryRun = body.dry_run !== false;
      const toTestPhone = body.to_test_phone === true;
      const phone = toTestPhone
        ? normalizePhone(Deno.env.get("TEST_PHONE")) || "+10000000000"
        : normalizePhone(body.phone) || "+10000000000";

      // Allow simulating against a synthetic context if no real pending check-in is selected
      let syntheticItem: CheckinPendingRow | undefined;
      if (body.synthetic && typeof body.synthetic === "object") {
        const s = body.synthetic as Record<string, any>;
        syntheticItem = {
          phone,
          client_id: String(s.client_id || "6873942"),
          client_name: String(s.client_name || "Test Client"),
          agent_id: String(s.agent_id || "0"),
          agent_first_name: String(s.agent_first_name || "Agent"),
          appt_date: String(s.appt_date || "unknown"),
          appt_label: s.appt_date && s.appt_date !== "unknown" ? `on ${shortDate(s.appt_date)}` : "",
          appt_set: String(s.appt_set || ""),
          fub_match: "none",
          appt_type: String(s.appt_type || ""),
          lead_source: String(s.lead_source || ""),
          client_type: String(s.client_type || "b"),
          stage: s.stage || null,
          met_date: s.met_date || null,
          known_met: Boolean(s.known_met),
          active: true,
          followups: Number(s.followups || 0),
          sent_count: 1,
          send_after: new Date().toISOString(),
          last_sent_at: new Date().toISOString(),
          last_touch: null,
          history: Array.isArray(s.history) ? s.history : [],
          send_error: null,
          source: "admin",
        };
      }

      const result = await handleReply(supabase, phone, text, { dryRun, syntheticItem });
      return jsonResponse({ ok: true, result });
    }

    // 2. START TEST CHECK-IN (NEVER falls back to SISU mobile_phone!)
    if (action === "start") {
      const clientId = String(body.client_id || "").trim();
      if (!clientId) return jsonResponse({ error: "client_id is required" }, 400);

      const settings = await loadSettings(supabase);
      const client = await getSisuClient(clientId);
      const clientName = `${client.first_name || ""} ${client.last_name || ""}`.trim();
      const agents = await getSisuAgents(settings.sisu_team_id);
      const sisuAgent = agents.get(String(client.agent_id));
      const agentFirst = String(body.agent_first_name || sisuAgent?.first_name || "");

      let phone: string | null = null;
      if (body.to_test_phone !== false) {
        // Default to TEST_PHONE for safety (brief §7.8)
        phone = normalizePhone(Deno.env.get("TEST_PHONE"));
        if (!phone) return jsonResponse({ error: "TEST_PHONE secret is not set" }, 400);
      } else {
        // Compliance rule: ONLY use consented personal_cell from hub roster — NEVER SISU mobile_phone
        const { data: rosterRow } = await supabase
          .from("checkin_agent_roster")
          .select("personal_cell, sms_consent")
          .eq("sisu_agent_id", String(client.agent_id))
          .maybeSingle();

        if (!rosterRow || !rosterRow.sms_consent || !rosterRow.personal_cell) {
          return jsonResponse(
            { error: "Agent does not have confirmed consent and personal cell on the Hub roster" },
            400,
          );
        }
        phone = normalizePhone(rosterRow.personal_cell);
        if (!phone) return jsonResponse({ error: "Invalid personal cell on Hub roster" }, 400);
      }

      const today = todayInfo(settings.tz_name);
      const apptDate = String(body.appt_date || today.date);
      const apptSet = client.appt_set_dt ? isoDate(client.appt_set_dt) : "";
      const apptLabel =
        apptDate !== "unknown"
          ? `on ${shortDate(apptDate)}`
          : apptSet
            ? `(set ${shortDate(apptSet)})`
            : "";

      // Optionally allow this specific client_id for live SISU writes when piloting specific appointments
      if (body.allow_sisu_write === true) {
        const currentList = String(settings.allowed_client_ids || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (!currentList.includes("*") && !currentList.includes(clientId)) {
          const updatedAllowed = [...currentList, clientId].join(",");
          await supabase
            .from("checkin_settings")
            .update({ allowed_client_ids: updatedAllowed, updated_by: auth.userId })
            .eq("id", 1);
        }
      }

      // Remove existing open duplicate for this phone + client
      await supabase
        .from("checkin_pending")
        .delete()
        .eq("phone", phone)
        .eq("client_id", clientId)
        .is("closed_at", null);

      const openBefore = await getOpenPendingForPhone(supabase, phone);
      const now = new Date();
      let sent = false;
      let sendError: string | null = null;
      let twilioSid: string | null = null;

      const baseRecord = {
        phone,
        client_id: clientId,
        client_name: clientName,
        agent_id: String(client.agent_id),
        agent_first_name: agentFirst,
        appt_set: apptSet,
        appt_type: String(body.appt_type || ""),
        lead_source: client.lead_type || "",
        client_type: client.type_id || "",
        appt_date: apptDate,
        appt_label: apptLabel,
        fub_match: "none",
        stage: null as null,
        met_date: null as null,
        known_met: false,
        paused: false,
        source: "admin" as const,
      };

      if (body.queue === true) {
        const { error: insErr } = await supabase.from("checkin_pending").insert({
          ...baseRecord,
          active: false,
          sent_count: 0,
          followups: 0,
          send_after: now.toISOString(),
          last_sent_at: null,
          history: [],
        });
        if (insErr) throw new Error(insErr.message);
      } else {
        const msg = checkinMessage(1, baseRecord, openBefore.length + 1, today.date);
        let finalMsg = msg;
        if (body.send === true) {
          try {
            finalMsg = await withOptOutNotice(supabase, phone, msg);
            const res = await sendSms(phone, finalMsg);
            twilioSid = res.sid;
            sent = true;
          } catch (err) {
            sendError = String(err);
          }
        }

        // Deactivate others for this phone first
        await supabase
          .from("checkin_pending")
          .update({ active: false })
          .eq("phone", phone)
          .is("closed_at", null);

        const { data: inserted, error: insErr } = await supabase
          .from("checkin_pending")
          .insert({
            ...baseRecord,
            active: true,
            sent_count: 1,
            followups: 0,
            last_sent_at: now.toISOString(),
            send_after: eveningOf(
              settings.tz_name,
              settings.evening_hour,
              addDays(today.date, 1),
            ).toISOString(),
            history: [{ w: "us", t: finalMsg }],
            send_error: sendError,
          })
          .select("id")
          .single();
        if (insErr) throw new Error(insErr.message);

        await recordMessage(supabase, {
          checkin_id: inserted?.id,
          client_id: clientId,
          phone_last4: phone.slice(-4),
          direction: "outbound",
          body: finalMsg,
          stage: "outcome",
          twilio_sid: twilioSid,
          dry_run: body.send !== true,
          error: sendError,
        });
      }

      await writeLog(supabase, {
        action: "start",
        client_id: clientId,
        phone_last4: phone.slice(-4),
        payload: { sent, sendError, queue: body.queue === true, to_test_phone: body.to_test_phone !== false },
      });

      return jsonResponse({
        ok: true,
        client_name: clientName,
        appt_date: apptDate,
        phone_last4: phone.slice(-4),
        sent,
        send_error: sendError,
      });
    }

    // 3. RESEND NOW FOR A SPECIFIC OPEN CHECK-IN
    if (action === "resend_now") {
      const checkinId = String(body.checkin_id || "").trim();
      if (!checkinId) return jsonResponse({ error: "checkin_id is required" }, 400);

      const settings = await loadSettings(supabase);
      if (settings.watcher_mode !== "live") {
        return jsonResponse(
          { error: `Cannot send SMS while watcher_mode is '${settings.watcher_mode}'. Switch to 'live' first.` },
          400,
        );
      }

      const { data: item, error: fErr } = await supabase
        .from("checkin_pending")
        .select("*")
        .eq("id", checkinId)
        .is("closed_at", null)
        .single();
      if (fErr || !item) return jsonResponse({ error: "Open check-in not found" }, 404);

      const row = item as CheckinPendingRow;
      const targetPhone = isTestMode(settings.allowed_client_ids)
        ? normalizePhone(Deno.env.get("TEST_PHONE"))
        : row.phone;
      if (!targetPhone) return jsonResponse({ error: "Target phone is not available" }, 400);

      const openList = await getOpenPendingForPhone(supabase, row.phone);
      const now = new Date();
      const today = todayInfo(settings.tz_name);
      const n = (row.sent_count || 0) + 1;
      const rawMsg = checkinMessage(n, row, openList.length, today.date);
      const msg = await withOptOutNotice(supabase, targetPhone, rawMsg);
      const { sid } = await sendSms(targetPhone, msg);

      const nextHistory = [
        ...(Array.isArray(row.history) ? row.history : []),
        { w: "us" as const, t: msg },
      ].slice(-12);

      await makeActive(supabase, row.phone, row.client_id, {
        history: nextHistory,
        followups: 0,
        sent_count: n,
        last_sent_at: now.toISOString(),
        send_after: eveningOf(
          settings.tz_name,
          settings.evening_hour,
          addDays(today.date, 1),
        ).toISOString(),
        send_error: null,
      });

      await recordMessage(supabase, {
        checkin_id: row.id,
        client_id: row.client_id,
        phone_last4: targetPhone.slice(-4),
        direction: "outbound",
        body: msg,
        stage: row.stage || "outcome",
        twilio_sid: sid,
      });

      await writeLog(supabase, {
        action: `sent_${n}_manual_resend`,
        client_id: row.client_id,
        phone_last4: targetPhone.slice(-4),
        payload: { twilio_sid: sid, triggered_by: auth.userId },
      });

      return jsonResponse({ ok: true, sent_count: n, twilio_sid: sid, body: msg });
    }

    // 4. CLEAR PHONE QUEUE (or TEST_PHONE)
    if (action === "clear_phone") {
      const phone =
        body.to_test_phone === true
          ? normalizePhone(Deno.env.get("TEST_PHONE"))
          : normalizePhone(body.phone);
      if (!phone) return jsonResponse({ error: "phone (or TEST_PHONE) is required" }, 400);

      const { data: closedRows } = await supabase
        .from("checkin_pending")
        .update({
          active: false,
          closed_at: new Date().toISOString(),
          close_reason: "admin_cleared",
        })
        .eq("phone", phone)
        .is("closed_at", null)
        .select("id");

      await writeLog(supabase, {
        action: "admin_clear_phone",
        phone_last4: phone.slice(-4),
        payload: { closed_count: (closedRows || []).length },
      });

      return jsonResponse({ ok: true, closed: (closedRows || []).length });
    }

    // 5. RUN SCHEDULE NOW
    if (action === "run_schedule") {
      const result = await runSchedule(supabase, {
        forceScan: body.force_scan === true,
        ignoreHours: body.ignore_hours === true,
        actor: "admin",
      });
      return jsonResponse({ ok: true, ...result });
    }

    // 6. RUN REPLY-READER TEST SUITE AGAINST CLAUDE
    if (action === "run_tests") {
      const settings = await loadSettings(supabase);
      const model = String(body.model || settings.claude_model || "claude-sonnet-5-5");
      const customTests = Array.isArray(body.tests)
        ? (body.tests as ReplyTestCase[])
        : DEFAULT_REPLY_TESTS;

      // Run in parallel chunks of 6 to finish well inside Edge Function timeout while respecting rate limits
      const results: Array<{
        id: string;
        name: string;
        reply: string;
        passed: boolean;
        failures: string[];
        parsed?: unknown;
        error?: string;
        duration_ms: number;
      }> = [];

      const chunkSize = 6;
      for (let i = 0; i < customTests.length; i += chunkSize) {
        const chunk = customTests.slice(i, i + chunkSize);
        const chunkRes = await Promise.all(
          chunk.map(async (tc) => {
            const started = Date.now();
            try {
              const parsed = await readReplyWithClaude(model, {
                today: tc.today,
                client: tc.client,
                appt_set: tc.appt_set,
                appt_date: tc.appt_date,
                appt_type: tc.appt_type,
                lead_source: tc.lead_source,
                history: tc.conversation || [],
                reply: tc.reply,
              });
              const evalRes = evaluateTestCase(tc, parsed);
              return {
                id: tc.id,
                name: tc.name,
                reply: tc.reply,
                passed: evalRes.passed,
                failures: evalRes.failures,
                parsed,
                duration_ms: Date.now() - started,
              };
            } catch (err) {
              return {
                id: tc.id,
                name: tc.name,
                reply: tc.reply,
                passed: false,
                failures: [err instanceof Error ? err.message : String(err)],
                error: err instanceof Error ? err.message : String(err),
                duration_ms: Date.now() - started,
              };
            }
          }),
        );
        results.push(...chunkRes);
      }

      const passed = results.filter((r) => r.passed).length;
      const total = results.length;

      await writeLog(supabase, {
        action: "reply_tests_run",
        payload: { model, passed, total, failed: total - passed },
      });

      return jsonResponse({
        ok: true,
        model,
        passed,
        total,
        all_passed: passed === total,
        results,
      });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    console.error("checkin-admin failed", action, err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : String(err) },
      500,
    );
  }
});
