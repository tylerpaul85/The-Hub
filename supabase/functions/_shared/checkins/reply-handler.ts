import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { readReplyWithClaude } from "./claude.ts";
import {
  addDays,
  clientAllowed,
  daysBetween,
  eveningOf,
  HOUR_MS,
  isoDate,
  isTestMode,
  localParts,
  normalizePhone,
  shortDate,
  todayInfo,
} from "./dates.ts";
import { getFubAppointments, matchFubAppointment } from "./fub.ts";
import {
  agreementLabel,
  agreementOf,
  checkinMessage,
  cleanReaction,
  isSeller,
  isSigningStage,
  listingGoingOut,
  LOST_RE,
  mentionsDay,
  MET_FORM_REMINDER,
  NO_SHOW_OR_CANCEL_RE,
  noMeetFollowupQuestion,
  pickByName,
  PLAIN_NO_RE,
  PLAIN_SKIP_RE,
  PLAIN_YES_RE,
  queueOrder,
  reschedQuestion,
  signingOptions,
  withOptOutNotice,
} from "./messages.ts";
import { syncRosterFromHub } from "./roster.ts";
import { getSisuAgents, getSisuTeamClients, updateSisuClient } from "./sisu.ts";
import { sendSms } from "./twilio.ts";
import type {
  CheckinPendingRow,
  CheckinSettings,
  ConversationLine,
  ParsedReply,
  ScanCandidateRow,
  ScanReport,
  WatcherMode,
} from "./types.ts";

export async function loadSettings(supabase: SupabaseClient): Promise<CheckinSettings> {
  const { data, error } = await supabase
    .from("checkin_settings")
    .select("*")
    .eq("id", 1)
    .single();
  if (error || !data) {
    throw new Error(`Failed to load checkin_settings: ${error?.message || "missing row"}`);
  }
  return data as CheckinSettings;
}

export async function writeLog(
  supabase: SupabaseClient,
  entry: {
    action: string;
    client_id?: string | null;
    phone_last4?: string | null;
    payload?: Record<string, unknown>;
  },
) {
  await supabase.from("checkin_log").insert({
    action: entry.action,
    client_id: entry.client_id ?? null,
    phone_last4: entry.phone_last4 ?? null,
    payload: entry.payload ?? {},
  });
}

export async function recordMessage(
  supabase: SupabaseClient,
  msg: {
    checkin_id?: string | null;
    client_id?: string | null;
    phone_last4?: string | null;
    direction: "outbound" | "inbound";
    body: string;
    stage?: string | null;
    twilio_sid?: string | null;
    parsed_json?: unknown;
    sisu_result?: unknown;
    dry_run?: boolean;
    error?: string | null;
  },
) {
  await supabase.from("checkin_messages").insert({
    checkin_id: msg.checkin_id ?? null,
    client_id: msg.client_id ?? null,
    phone_last4: msg.phone_last4 ?? null,
    direction: msg.direction,
    body: msg.body,
    stage: msg.stage ?? null,
    twilio_sid: msg.twilio_sid ?? null,
    parsed_json: msg.parsed_json ?? null,
    sisu_result: msg.sisu_result ?? null,
    dry_run: Boolean(msg.dry_run),
    error: msg.error ?? null,
  });
}

export async function getOpenPendingForPhone(
  supabase: SupabaseClient,
  phone: string,
): Promise<CheckinPendingRow[]> {
  const { data, error } = await supabase
    .from("checkin_pending")
    .select("*")
    .eq("phone", phone)
    .is("closed_at", null)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to load pending check-ins: ${error.message}`);
  return (data || []) as CheckinPendingRow[];
}

export async function makeActive(
  supabase: SupabaseClient,
  phone: string,
  clientId: string,
  patch: Partial<CheckinPendingRow> = {},
): Promise<void> {
  // Clear active flag on other open rows for this phone first (preserves partial unique index)
  await supabase
    .from("checkin_pending")
    .update({ active: false })
    .eq("phone", phone)
    .is("closed_at", null)
    .neq("client_id", String(clientId));

  await supabase
    .from("checkin_pending")
    .update({ ...patch, active: true })
    .eq("phone", phone)
    .eq("client_id", String(clientId))
    .is("closed_at", null);
}

async function closeCheckinRow(
  supabase: SupabaseClient,
  phone: string,
  clientId: string,
  closeReason: string,
): Promise<void> {
  await supabase
    .from("checkin_pending")
    .update({
      active: false,
      closed_at: new Date().toISOString(),
      close_reason: closeReason,
    })
    .eq("phone", phone)
    .eq("client_id", String(clientId))
    .is("closed_at", null);
}

async function patchCheckinRow(
  supabase: SupabaseClient,
  phone: string,
  clientId: string,
  patch: Partial<CheckinPendingRow>,
): Promise<void> {
  await supabase
    .from("checkin_pending")
    .update(patch)
    .eq("phone", phone)
    .eq("client_id", String(clientId))
    .is("closed_at", null);
}

export async function nextInQueue(
  supabase: SupabaseClient,
  settings: CheckinSettings,
  phone: string,
  justHandledId: string | null = null,
  mutation:
    | { type: "close"; reason: string }
    | { type: "patch"; patch: Partial<CheckinPendingRow> }
    | null = null,
): Promise<string> {
  const now = new Date();

  if (mutation && justHandledId) {
    if (mutation.type === "close") {
      await closeCheckinRow(supabase, phone, justHandledId, mutation.reason);
    } else {
      await patchCheckinRow(supabase, phone, justHandledId, {
        ...mutation.patch,
        active: false,
      });
    }
  } else if (justHandledId) {
    await patchCheckinRow(supabase, phone, justHandledId, { active: false });
  }

  const items = await getOpenPendingForPhone(supabase, phone);
  const eligible = queueOrder(
    items.filter(
      (i) =>
        !i.active &&
        !i.paused &&
        i.client_id !== String(justHandledId) &&
        now >= new Date(i.send_after || 0),
    ),
  );
  const next = eligible[0];
  if (!next) return "";

  const waitingNow = items.filter(
    (i) => !i.paused && (now >= new Date(i.send_after || 0) || i.client_id === next.client_id),
  ).length;
  const left = waitingNow > 1 ? ` (${waitingNow} left)` : "";

  const labelPart = next.appt_label ? ` ${next.appt_label}` : "";
  const question =
    next.stage === "resched_followup"
      ? `Next: ${reschedQuestion(next)}${left}`
      : isSigningStage(next)
        ? `Next: did ${next.client_name} sign the ${agreementOf(next)} yet? Reply ${signingOptions(next)}.${left}`
        : `Next: did you meet with ${next.client_name}${labelPart}? Reply YES or NO.${left}`;

  const nextSentCount = (next.sent_count || 0) + 1;
  const nextHistory: ConversationLine[] = [
    ...(Array.isArray(next.history) ? next.history : []),
    { w: "us" as const, t: question },
  ].slice(-12);

  await makeActive(supabase, phone, next.client_id, {
    sent_count: nextSentCount,
    last_sent_at: now.toISOString(),
    send_after: eveningOf(
      settings.tz_name,
      settings.evening_hour,
      addDays(todayInfo(settings.tz_name).date, 1),
    ).toISOString(),
    history: nextHistory,
    followups: 0,
  });

  await recordMessage(supabase, {
    checkin_id: next.id,
    client_id: next.client_id,
    phone_last4: phone.slice(-4),
    direction: "outbound",
    body: question,
    stage: next.stage || "outcome",
  });

  await writeLog(supabase, {
    action: `sent_${nextSentCount}_chained`,
    client_id: next.client_id,
    phone_last4: phone.slice(-4),
    payload: { open_for_agent: items.length },
  });

  return ` ${question}`;
}

export async function closeResolvedCheckins(
  supabase: SupabaseClient,
  openIds: Set<string>,
  unsignedIds: Set<string>,
): Promise<number> {
  const { data: rows, error } = await supabase
    .from("checkin_pending")
    .select("id, phone, client_id, stage, sent_count, source")
    .eq("source", "watcher")
    .is("closed_at", null);

  if (error || !rows || rows.length === 0) return 0;

  const toClose: Array<{
    id: string;
    phone: string;
    client_id: string;
    sent_count: number;
  }> = [];

  for (const row of rows as Array<
    Pick<CheckinPendingRow, "id" | "phone" | "client_id" | "stage" | "sent_count" | "source">
  >) {
    const stillOpen = (isSigningStage(row) ? unsignedIds : openIds).has(String(row.client_id));
    if (!stillOpen && row.id) {
      toClose.push({
        id: row.id,
        phone: row.phone,
        client_id: row.client_id,
        sent_count: row.sent_count || 0,
      });
    }
  }

  if (toClose.length === 0) return 0;

  const ids = toClose.map((d) => d.id);
  await supabase
    .from("checkin_pending")
    .update({
      active: false,
      closed_at: new Date().toISOString(),
      close_reason: "closed_resolved_in_sisu",
    })
    .in("id", ids);

  for (const d of toClose) {
    await writeLog(supabase, {
      action: "closed_resolved_in_sisu",
      client_id: d.client_id,
      phone_last4: d.phone.slice(-4),
      payload: { texts_sent: d.sent_count },
    });
  }

  return toClose.length;
}

export async function scanSisu(
  supabase: SupabaseClient,
  settings: CheckinSettings,
  mode: WatcherMode,
  local: { date: string; hour: number; minute: number },
  actor: string,
): Promise<{ report: ScanReport; roster: { hub_agents: number; matched: number; consented: number; sisu_agents_not_in_hub: number } }> {
  const now = new Date();
  const testMode = isTestMode(settings.allowed_client_ids);
  const sisuAgents = await getSisuAgents(settings.sisu_team_id);
  const { phoneBook, report: rosterReport } = await syncRosterFromHub(
    supabase,
    settings,
    sisuAgents,
  );
  const fub = await getFubAppointments(supabase, settings, local);

  const afterDays = Number(settings.checkin_after_days ?? 0);
  const maxAgeDays = Number(settings.checkin_max_age_days ?? 60);
  const start = addDays(local.date, -maxAgeDays);
  const end = addDays(local.date, -afterDays);

  const rows = await getSisuTeamClients({
    teamId: settings.sisu_team_id,
    adminAgentId: settings.sisu_admin_agent_id,
    startDate: start,
    endDate: end,
  });

  const open = rows.filter((c) => c.appt_set_dt && !c.appt_dt && c.status === "N");
  const openIds = new Set(open.map((c) => String(c.client_id)));
  const unsignedIds = new Set(
    rows
      .filter((c) => c.appt_dt && !c.signed_dt && c.status === "N")
      .map((c) => String(c.client_id)),
  );

  const closed =
    mode === "live" ? await closeResolvedCheckins(supabase, openIds, unsignedIds) : 0;

  const { data: askedRows } = await supabase
    .from("checkin_asked_clients")
    .select("client_id")
    .gt("expires_at", now.toISOString());
  const askedSet = new Set(
    (askedRows || []).map((r: { client_id: string }) => String(r.client_id)),
  );

  const testPhone = normalizePhone(Deno.env.get("TEST_PHONE"));
  const candidates: ScanCandidateRow[] = [];
  let created = 0;

  for (const c of open) {
    const clientIdStr = String(c.client_id);
    const agentIdStr = String(c.agent_id);
    const agent = sisuAgents.get(agentIdStr);
    const apptSet = isoDate(c.appt_set_dt);
    const already = askedSet.has(clientIdStr);
    const allowed = clientAllowed(settings.allowed_client_ids, clientIdStr);
    const entry = phoneBook[agentIdStr];
    const consented = Boolean(entry && entry.cell && entry.consent);

    let status: string;
    if (already) status = "already asked";
    else if (!allowed) status = "skipped (test mode)";
    else if (!testMode && !entry) status = "agent not on roster";
    else if (!testMode && !entry.cell) status = "no personal cell on roster";
    else if (!testMode && !consented) status = "no consent on file";
    else status = "would text";

    const clientName = `${c.first_name || ""} ${c.last_name || ""}`.trim();
    const fubMatch = matchFubAppointment(fub.index, c.email, clientName, apptSet);
    const firstTextDay = fubMatch && fubMatch.date > local.date ? fubMatch.date : local.date;

    const row: ScanCandidateRow = {
      client_id: clientIdStr,
      client_name: clientName,
      agent: agent
        ? `${agent.first_name || ""} ${agent.last_name || ""}`.trim()
        : `agent ${agentIdStr}`,
      agent_id: agentIdStr,
      appt_set: apptSet,
      days_since_set: daysBetween(apptSet, local.date),
      fub_appt_date: fubMatch ? fubMatch.date : null,
      fub_appt_type: fubMatch ? fubMatch.type : null,
      fub_match: fubMatch ? fubMatch.by : "none",
      first_text_on: firstTextDay,
      status,
      roster: !entry
        ? "not on roster"
        : !entry.cell
          ? "no cell"
          : entry.consent
            ? "consented"
            : "needs consent",
    };
    candidates.push(row);

    if (mode !== "live" || status !== "would text") continue;

    const phone = testMode ? testPhone : normalizePhone(entry?.cell);
    if (!phone) {
      row.status = testMode ? "no TEST_PHONE set" : "bad cell number on roster";
      continue;
    }

    const sendAfterIso = eveningOf(
      settings.tz_name,
      settings.evening_hour,
      firstTextDay,
    ).toISOString();

    // Ensure no duplicate open row for this phone+client
    await supabase
      .from("checkin_pending")
      .delete()
      .eq("phone", phone)
      .eq("client_id", row.client_id)
      .is("closed_at", null);

    const { error: insertErr } = await supabase.from("checkin_pending").insert({
      phone,
      client_id: row.client_id,
      client_name: row.client_name,
      agent_id: agentIdStr,
      agent_first_name: agent?.first_name || "",
      appt_date: fubMatch ? fubMatch.date : "unknown",
      appt_label: fubMatch ? `on ${shortDate(fubMatch.date)}` : `(set ${shortDate(apptSet)})`,
      appt_set: apptSet,
      fub_match: row.fub_match,
      appt_type: fubMatch ? fubMatch.type : "",
      lead_source: c.lead_type || "",
      client_type: c.type_id || "",
      stage: null,
      met_date: null,
      known_met: false,
      active: false,
      paused: false,
      followups: 0,
      sent_count: 0,
      send_after: sendAfterIso,
      last_sent_at: null,
      last_touch: null,
      history: [],
      send_error: null,
      source: "watcher",
    });

    if (insertErr) {
      console.error("Failed to queue check-in", row.client_id, insertErr.message);
      row.status = `queue error: ${insertErr.message}`;
      continue;
    }

    await supabase.from("checkin_asked_clients").upsert(
      {
        client_id: row.client_id,
        asked_at: now.toISOString(),
        expires_at: new Date(now.getTime() + 60 * 24 * 3600 * 1000).toISOString(),
      },
      { onConflict: "client_id" },
    );

    askedSet.add(row.client_id);
    row.status = "check-in created";
    created++;
  }

  const report: ScanReport = {
    at: now.toISOString(),
    mode,
    test_mode: testMode,
    window: { appt_set_from: start, appt_set_to: end },
    sisu_rows: rows.length,
    open_count: open.length,
    created,
    closed,
    fub_enabled: fub.enabled,
    candidates,
  };

  await Promise.all([
    supabase.from("checkin_reports").upsert(
      { report_key: "last_scan", data: report },
      { onConflict: "report_key" },
    ),
    supabase
      .from("checkin_settings")
      .update({ last_scan_at: now.toISOString() })
      .eq("id", 1),
    writeLog(supabase, {
      action: "scan",
      payload: {
        mode,
        test_mode: testMode,
        actor,
        sisu_rows: rows.length,
        open_count: open.length,
        created,
        closed,
        fub_enabled: fub.enabled,
      },
    }),
  ]);

  return {
    report,
    roster: {
      hub_agents: rosterReport.hub_agents,
      matched: rosterReport.matched,
      consented: rosterReport.consented,
      sisu_agents_not_in_hub: rosterReport.sisu_agents_not_in_hub.length,
    },
  };
}

export async function sendDueReminders(
  supabase: SupabaseClient,
  settings: CheckinSettings,
  now: Date,
  local: { date: string; hour: number; minute: number },
): Promise<{ sends: number; errors: number; waiting: number }> {
  const maxSends = Number(settings.max_sends_per_run || 25);
  let sends = 0;
  let errors = 0;
  let waiting = 0;

  const { data: allOpen, error } = await supabase
    .from("checkin_pending")
    .select("*")
    .is("closed_at", null)
    .order("phone", { ascending: true });

  if (error || !allOpen || allOpen.length === 0) {
    return { sends, errors, waiting };
  }

  const byPhone = new Map<string, CheckinPendingRow[]>();
  for (const row of allOpen as CheckinPendingRow[]) {
    const list = byPhone.get(row.phone) || [];
    list.push(row);
    byPhone.set(row.phone, list);
  }

  for (const [phone, items] of byPhone.entries()) {
    const due = (i: CheckinPendingRow) => !i.paused && now >= new Date(i.send_after || 0);
    let item = items.find((i) => i.active);
    if (!item) item = queueOrder(items.filter(due))[0];
    if (!item || !due(item)) continue;

    if (sends >= maxSends) {
      waiting++;
      continue;
    }

    const n = (item.sent_count || 0) + 1;
    const rawMsg = checkinMessage(n, item, items.filter((i) => !i.paused).length, local.date);
    try {
      const msg = await withOptOutNotice(supabase, phone, rawMsg);
      const { sid } = await sendSms(phone, msg);
      const nextHistory: ConversationLine[] = [
        ...(Array.isArray(item.history) ? item.history : []),
        { w: "us" as const, t: msg },
      ].slice(-12);

      await makeActive(supabase, phone, item.client_id, {
        history: nextHistory,
        followups: 0,
        sent_count: n,
        last_sent_at: now.toISOString(),
        send_after: eveningOf(
          settings.tz_name,
          settings.evening_hour,
          addDays(local.date, 1),
        ).toISOString(),
        send_error: null,
      });

      await recordMessage(supabase, {
        checkin_id: item.id,
        client_id: item.client_id,
        phone_last4: phone.slice(-4),
        direction: "outbound",
        body: msg,
        stage: item.stage || "outcome",
        twilio_sid: sid,
      });

      sends++;
      await writeLog(supabase, {
        action: `sent_${n}`,
        client_id: item.client_id,
        phone_last4: phone.slice(-4),
        payload: { open_for_agent: items.length, twilio_sid: sid },
      });
    } catch (err) {
      const errMsg = String(err).slice(0, 200);
      await patchCheckinRow(supabase, phone, item.client_id, {
        send_error: errMsg,
        send_after: new Date(now.getTime() + HOUR_MS).toISOString(),
      });

      await recordMessage(supabase, {
        checkin_id: item.id,
        client_id: item.client_id,
        phone_last4: phone.slice(-4),
        direction: "outbound",
        body: rawMsg,
        stage: item.stage || "outcome",
        error: errMsg,
      });

      // Automatically flag Twilio 21610 (STOP opt-out) on roster
      if (errMsg.includes("21610")) {
        await supabase
          .from("checkin_agent_roster")
          .update({ opted_out_twilio: true, opted_out_at: now.toISOString() })
          .eq("personal_cell", phone);
      }

      errors++;
      await writeLog(supabase, {
        action: `send_${n}_failed`,
        client_id: item.client_id,
        phone_last4: phone.slice(-4),
        payload: { error: errMsg },
      });
    }
  }

  return { sends, errors, waiting };
}

export async function runSchedule(
  supabase: SupabaseClient,
  opts: { forceScan?: boolean; ignoreHours?: boolean; actor?: string } = {},
) {
  const settings = await loadSettings(supabase);
  const mode = settings.watcher_mode;
  const summary: Record<string, unknown> = {
    mode,
    test_mode: isTestMode(settings.allowed_client_ids),
  };

  if (mode === "off") {
    return { ...summary, skipped: "watcher_mode is off" };
  }

  const now = new Date();
  const local = localParts(settings.tz_name, now);
  const scanStart = Number(settings.scan_start_hour ?? 8);
  const evening = Number(settings.evening_hour ?? 18);
  const endHour = Number(settings.send_end_hour ?? 20);
  summary.local_time = `${local.date} ${String(local.hour).padStart(2, "0")}:${String(
    local.minute,
  ).padStart(2, "0")}`;

  const scanHours = local.hour >= scanStart && local.hour < endHour;
  const sendHours = local.hour >= evening && local.hour < endHour;

  if (!scanHours && !opts.ignoreHours) {
    return {
      ...summary,
      skipped: `outside hours (${scanStart}:00-${endHour}:00 ${settings.tz_name})`,
    };
  }

  const lastScanMs = settings.last_scan_at ? Date.parse(settings.last_scan_at) : 0;
  const firstEveningRun =
    sendHours &&
    lastScanMs < eveningOf(settings.tz_name, settings.evening_hour, local.date).getTime();

  if (opts.forceScan || firstEveningRun || now.getTime() - lastScanMs > 55 * 60 * 1000) {
    const scanRes = await scanSisu(supabase, settings, mode, local, opts.actor || "scheduler");
    summary.roster = scanRes.roster;
    summary.scan = {
      open_count: scanRes.report.open_count,
      created: scanRes.report.created,
      closed: scanRes.report.closed,
      sisu_rows: scanRes.report.sisu_rows,
    };
  }

  if (mode === "live" && (sendHours || opts.ignoreHours)) {
    summary.reminders = await sendDueReminders(supabase, settings, now, local);
  }

  return summary;
}

export interface HandleReplyResult {
  action: string;
  client_id?: string;
  parsed?: ParsedReply;
  sisu?: Record<string, unknown>;
  error?: string;
  dry_run?: boolean;
  reply: string;
}

/**
 * 100% faithful port of reference/original-worker.js handleReply().
 * Keeps every outgoing SMS wording and every code-side safeguard intact.
 */
export async function handleReply(
  supabase: SupabaseClient,
  phone: string,
  text: string,
  opts: {
    dryRun: boolean;
    syntheticItem?: CheckinPendingRow;
  },
): Promise<HandleReplyResult> {
  const settings = await loadSettings(supabase);
  const pending = opts.syntheticItem
    ? [opts.syntheticItem]
    : await getOpenPendingForPhone(supabase, phone);
  const base = { phone_last4: phone.slice(-4), text };

  if (pending.length === 0) {
    const out: HandleReplyResult = {
      action: "no_pending",
      reply:
        "Thanks! There's no open appointment check-in for you right now. Questions? Email info@mattsmithrealestategroup.com.",
    };
    await writeLog(supabase, {
      action: out.action,
      phone_last4: base.phone_last4,
      payload: { text, reply: out.reply },
    });
    return out;
  }

  const lastTouched = () =>
    [...pending].sort((a, b) =>
      String(b.last_touch || b.last_sent_at || "").localeCompare(
        String(a.last_touch || a.last_sent_at || ""),
      ),
    )[0];

  const item =
    pending.length === 1
      ? pending[0]
      : pickByName(pending, text) || pending.find((p) => p.active) || lastTouched() || null;

  if (!item) {
    const out: HandleReplyResult = {
      action: "ask_which",
      reply: `Thanks! Which client is this about: ${pending.map((p) => p.client_name).join(", ")}?`,
    };
    await writeLog(supabase, {
      action: out.action,
      phone_last4: base.phone_last4,
      payload: { text, reply: out.reply },
    });
    return out;
  }

  const allowed = clientAllowed(settings.allowed_client_ids, item.client_id);
  const effectiveDryRun = opts.dryRun || !allowed;

  const finish = async (out: HandleReplyResult): Promise<HandleReplyResult> => {
    if (opts.dryRun) {
      out.dry_run = true;
      out.reply = `[TEST - nothing saved] ${out.reply}`;
    } else if (!allowed) {
      out.dry_run = true;
      out.reply = `[TEST - SISU not changed] ${out.reply}`;
    }

    if (!opts.syntheticItem) {
      await recordMessage(supabase, {
        checkin_id: item.id,
        client_id: item.client_id,
        phone_last4: base.phone_last4,
        direction: "inbound",
        body: text,
        stage: item.stage || "outcome",
        parsed_json: out.parsed ?? null,
        sisu_result: out.sisu ?? null,
        dry_run: Boolean(out.dry_run),
        error: out.error ?? null,
      });

      if (out.reply) {
        await recordMessage(supabase, {
          checkin_id: item.id,
          client_id: item.client_id,
          phone_last4: base.phone_last4,
          direction: "outbound",
          body: out.reply,
          stage: item.stage || "outcome",
          dry_run: Boolean(out.dry_run),
        });
      }
    }

    await writeLog(supabase, {
      action: out.action,
      client_id: out.client_id || item.client_id,
      phone_last4: base.phone_last4,
      payload: {
        text,
        reply: out.reply,
        parsed: out.parsed,
        sisu: out.sisu,
        dry_run: out.dry_run,
        error: out.error,
      },
    });
    return out;
  };

  const today = todayInfo(settings.tz_name);
  const clean = cleanReaction(text);
  const history: ConversationLine[] = Array.isArray(item.history) ? item.history : [];
  const hasApptDate = Boolean(item.appt_date && item.appt_date !== "unknown");

  const makeFastParsed = (partial: Partial<ParsedReply>): ParsedReply => ({
    outcome: "unclear",
    appt_met_date: null,
    signed: null,
    signed_date: null,
    agreement_type: null,
    reschedule_date: null,
    next_step: null,
    next_step_date: null,
    other_client_mentioned: null,
    answer: null,
    confidence: 1,
    clarifying_question: null,
    ...partial,
  });

  // Deterministic fast-path for unambiguous YES / NO / SKIP / LOST / NO-SHOW replies
  let fastPath = false;
  let parsed: ParsedReply | null = null;

  if (!item.stage && !item.known_met) {
    if (PLAIN_YES_RE.test(clean)) {
      parsed = makeFastParsed({
        outcome: "met",
        appt_met_date: hasApptDate ? item.appt_date : null,
      });
      fastPath = true;
    } else if (PLAIN_NO_RE.test(clean)) {
      parsed = makeFastParsed({ outcome: "not_met" });
      fastPath = true;
    } else if (PLAIN_SKIP_RE.test(clean)) {
      parsed = makeFastParsed({ outcome: "skip" });
      fastPath = true;
    }
  } else if (item.stage === "ask_signed" || item.stage === "sign_followup") {
    if (LOST_RE.test(clean)) {
      parsed = makeFastParsed({ outcome: "cancelled" });
      fastPath = true;
    } else if (
      /^\s*(y|ya|yes|yep|yeah|yup|signed|they did|she did|he did|they signed|she signed|he signed|at the appt|at the appointment|at appt)\s*[.!]?\s*$/i.test(
        clean,
      )
    ) {
      parsed = makeFastParsed({ outcome: "met", signed: true });
      fastPath = true;
    } else if (
      /^\s*(n|no|nope|nah|not yet|not signed|negative|sent|being sent|sending|sent out|docusign|dotloop)\s*[.!]?\s*$/i.test(
        clean,
      )
    ) {
      parsed = makeFastParsed({ outcome: "met", signed: false });
      fastPath = true;
    }
  } else if (item.stage === "resched_followup") {
    if (LOST_RE.test(clean)) {
      parsed = makeFastParsed({ outcome: "cancelled" });
      fastPath = true;
    } else if (PLAIN_NO_RE.test(clean) || NO_SHOW_OR_CANCEL_RE.test(clean)) {
      parsed = makeFastParsed({
        outcome: NO_SHOW_OR_CANCEL_RE.test(clean) ? "no_show" : "not_met",
      });
      fastPath = true;
    }
  }

  if (!parsed) {
    try {
      parsed = await readReplyWithClaude(settings.claude_model, {
        today,
        client: item.client_name,
        appt_set: item.appt_set || "unknown",
        appt_date: item.appt_date || "unknown",
        appt_type: item.appt_type,
        lead_source: item.lead_source,
        history,
        reply: clean,
      });
    } catch (err) {
      console.error("AI reply reader failed", String(err));
      return finish({
        action: "ai_reader_error",
        client_id: item.client_id,
        error: String(err),
        reply: "Thanks, got your message. We'll follow up shortly.",
      });
    }
  }

  const name = item.client_name;
  const knownDate = hasApptDate && item.appt_date === today.date;
  const agentWords = [
    ...history.filter((h) => h.w === "agent").map((h) => h.t),
    clean,
  ].join(" ");
  const lastUs = [...history].reverse().find((h) => h.w === "us");
  const offeredDate =
    hasApptDate &&
    Boolean(
      lastUs &&
        (lastUs.t.includes(`scheduled for ${shortDate(item.appt_date)}`) ||
          lastUs.t.includes(`on ${shortDate(item.appt_date)}`)),
    );
  const confirmedOffered = (fastPath || offeredDate) && parsed.appt_met_date === item.appt_date;

  // Safeguard 1: Never trust a met/signed date unless agent named a day or confirmed offered date
  if (!knownDate && !mentionsDay(agentWords) && !confirmedOffered) {
    parsed.appt_met_date = null;
    parsed.signed_date = null;
  }

  // Safeguard 2: A reply with no question cannot be outcome "question"
  if (
    parsed.outcome === "question" &&
    !/\?|^\s*(when|what|who|whose|which|where|why|how|is|was|did|do|can|could)\b|\bcall me\b|\bcan we talk\b|\btext me later\b/i.test(
      clean,
    )
  ) {
    parsed.outcome =
      parsed.appt_met_date || /\b(y|ya|yea|yeah|yes|yep|yup|good|great|went well)\b/i.test(clean)
        ? "met"
        : "unclear";
  }

  const dayGiven = Boolean(
    parsed.outcome === "met" && parsed.appt_met_date && mentionsDay(agentWords),
  );
  const withHistory = (ours?: string): ConversationLine[] =>
    [
      ...history,
      { w: "agent" as const, t: clean },
      ...(ours ? [{ w: "us" as const, t: ours }] : []),
    ].slice(-12);

  const maxAsks = Number(settings.max_followups || 3);
  const touch = new Date().toISOString();
  const learnedMet = parsed.outcome === "met" && !item.known_met;
  const askedSoFar = learnedMet ? 0 : Number(item.followups || 0);

  const settle = async (
    out: HandleReplyResult,
    mutation:
      | { type: "close"; reason: string }
      | { type: "patch"; patch: Partial<CheckinPendingRow> },
  ): Promise<HandleReplyResult> => {
    if (!opts.dryRun && !opts.syntheticItem) {
      out.reply += await nextInQueue(supabase, settings, phone, item.client_id, mutation);
    }
    return finish(out);
  };

  const later = (lead: string, action = "skipped") =>
    settle(
      { action, client_id: item.client_id, parsed, reply: lead },
      {
        type: "patch",
        patch: {
          active: false,
          followups: 0,
          last_touch: touch,
          known_met: item.known_met || parsed.outcome === "met",
          send_after: eveningOf(
            settings.tz_name,
            settings.evening_hour,
            addDays(today.date, 1),
          ).toISOString(),
          history: withHistory(lead),
        },
      },
    );

  const clarify = async (question: string): Promise<HandleReplyResult> => {
    if (askedSoFar >= maxAsks) {
      return later(
        `No problem, I'll check back on ${name} tomorrow. Reply anytime with the outcome and day.`,
        "skipped_after_followups",
      );
    }
    if (!opts.dryRun && !opts.syntheticItem) {
      await makeActive(supabase, phone, item.client_id, {
        followups: askedSoFar + 1,
        last_touch: touch,
        known_met: item.known_met || parsed.outcome === "met",
        history: withHistory(question),
      });
    }
    return finish({ action: "clarify", client_id: item.client_id, parsed, reply: question });
  };

  const defaultAsk = item.known_met
    ? `Sorry, I didn't catch the day. What day did you meet with ${name}? (e.g. today, yesterday, or M/D — or reply "skip")`
    : `Sorry, I didn't catch that. Did you meet with ${name}? Please reply YES or NO (or "skip" for later).`;

  const signFollowUp = (out: HandleReplyResult, metDate?: string | null) =>
    settle(out, {
      type: "patch",
      patch: {
        stage: "sign_followup",
        met_date: metDate || item.met_date,
        known_met: true,
        active: false,
        followups: 0,
        last_touch: touch,
        send_after: eveningOf(
          settings.tz_name,
          settings.evening_hour,
          addDays(today.date, Number(settings.sign_followup_days || 1)),
        ).toISOString(),
        history: withHistory(out.reply).slice(-6),
      },
    });

  const reschedFollowUp = (out: HandleReplyResult) =>
    settle(out, {
      type: "patch",
      patch: {
        stage: "resched_followup",
        active: false,
        followups: 0,
        last_touch: touch,
        send_after: eveningOf(
          settings.tz_name,
          settings.evening_hour,
          addDays(today.date, Number(settings.resched_followup_days || 7)),
        ).toISOString(),
        history: withHistory(out.reply).slice(-6),
      },
    });

  // STAGE: ask_signed / sign_followup
  if (item.stage === "ask_signed" || item.stage === "sign_followup") {
    const lost = parsed.outcome === "cancelled" || LOST_RE.test(clean);
    if (lost) {
      return settle(
        {
          action: "lost",
          client_id: item.client_id,
          parsed,
          reply: `Thanks, noted. I'll stop asking about ${name}.`,
        },
        { type: "close", reason: "lost" },
      );
    }

    const saysYes =
      /^\s*(y|ya|yes|yep|yeah|yup|signed|they did|she did|he did|they signed|she signed|he signed|at the appt|at the appointment|at appt)\b/i.test(
        clean,
      );
    const saysNo =
      /^\s*(n|no|nope|nah|not yet|not signed|negative|sent|being sent|sending|getting it sent|sent out|docusign|dotloop)\b/i.test(
        clean,
      );
    const yes = saysYes || (!saysNo && parsed.signed === true);
    const no = !yes && (saysNo || parsed.signed === false || parsed.outcome === "skip");

    if (yes) {
      const signedDate =
        (mentionsDay(clean) && parsed.signed_date) ||
        (item.stage === "sign_followup" ? today.date : item.met_date) ||
        today.date;
      const sisuResult = effectiveDryRun
        ? { dry_run: true, would_write: { signed_dt: signedDate } }
        : await updateSisuClient(item.client_id, { signed_dt: signedDate });

      if (sisuResult.error) {
        return finish({
          action: "sisu_error",
          client_id: item.client_id,
          parsed,
          sisu: sisuResult,
          reply: `Thanks! Got it for ${name}, but SISU didn't accept the signed date. The team will fix it.`,
        });
      }

      const agreement = agreementLabel(parsed, item);
      const kept = sisuResult.skipped && sisuResult.skipped.signed_dt;
      const reply = kept
        ? `Thanks! SISU already had a signed date for ${name} (${shortDate(
            isoDate(kept),
          )}), so I left it as is.`
        : `Got it, SISU updated for ${name}: ${agreement} signed ${shortDate(signedDate)} ✅.`;

      const action = kept ? "signed_already_set" : "signed_updated";
      return settle(
        { action, client_id: item.client_id, parsed, sisu: sisuResult, reply },
        { type: "close", reason: action },
      );
    }

    if (no) {
      const nextNote = parsed.next_step ? ` Noted: ${parsed.next_step}.` : "";
      if (listingGoingOut(item, clean, parsed)) {
        return settle(
          {
            action: "sent_out_closed",
            client_id: item.client_id,
            parsed,
            reply: `Thanks! Noted the listing agreement for ${name} is going out for signature. ${MET_FORM_REMINDER}`,
          },
          { type: "close", reason: "sent_out_closed" },
        );
      }
      return signFollowUp({
        action: "not_signed",
        client_id: item.client_id,
        parsed,
        reply: `Thanks, noted ${name} hasn't signed yet.${nextNote} I'll check back tomorrow.`,
      });
    }

    if (Number(item.followups || 0) >= 1) {
      return signFollowUp({
        action: "signed_unanswered",
        client_id: item.client_id,
        parsed,
        reply: `No problem, I'll check back on ${name} tomorrow.`,
      });
    }

    const again = `Just checking: did ${name} sign the ${agreementOf(
      item,
    )}? Please reply ${signingOptions(item)}.`;
    if (!opts.dryRun && !opts.syntheticItem) {
      await makeActive(supabase, phone, item.client_id, {
        followups: 1,
        last_touch: touch,
        history: withHistory(again),
      });
    }
    return finish({ action: "clarify_signed", client_id: item.client_id, parsed, reply: again });
  }

  // STAGE: resched_followup
  if (item.stage === "resched_followup") {
    if (LOST_RE.test(clean)) {
      return settle(
        {
          action: "resched_lost",
          client_id: item.client_id,
          parsed,
          reply: `Thanks, noted. I'll stop asking about ${name}. Please mark them as lost in SISU.`,
        },
        { type: "close", reason: "resched_lost" },
      );
    }
    if (
      PLAIN_NO_RE.test(clean) ||
      NO_SHOW_OR_CANCEL_RE.test(clean) ||
      ["no_show", "cancelled", "not_met", "skip"].includes(parsed.outcome)
    ) {
      return reschedFollowUp({
        action: "resched_not_yet",
        client_id: item.client_id,
        parsed,
        reply: `Thanks, noted. I'll check back on ${name} next week — or reply with a new date or "lost" anytime.`,
      });
    }
    if (!["rescheduled", "met", "question"].includes(parsed.outcome)) {
      if (Number(item.followups || 0) >= 1) {
        return reschedFollowUp({
          action: "resched_not_yet",
          client_id: item.client_id,
          parsed,
          reply: `No problem, I'll check back on ${name} next week.`,
        });
      }
      const again = `Sorry, I didn't catch that. For ${name}, reply with the new date if rescheduled, "no show", or "lost".`;
      if (!opts.dryRun && !opts.syntheticItem) {
        await makeActive(supabase, phone, item.client_id, {
          followups: 1,
          last_touch: touch,
          history: withHistory(again),
        });
      }
      return finish({ action: "clarify_resched", client_id: item.client_id, parsed, reply: again });
    }
  }

  if (parsed.outcome === "skip") {
    return later(`No problem, we'll come back to ${name} tomorrow.`);
  }

  if (parsed.outcome === "not_mine") {
    if (!opts.dryRun && !opts.syntheticItem) {
      await supabase.from("checkin_flags").upsert(
        {
          client_id: item.client_id,
          client_name: name,
          sisu_agent_id: item.agent_id,
          agent_first_name: item.agent_first_name,
          phone_last4: phone.slice(-4),
          reason: "agent says not their client",
          agent_reply: clean,
          status: "open",
          resolved_at: null,
          resolved_by: null,
        },
        { onConflict: "client_id" },
      );
    }
    return settle(
      {
        action: "flagged_not_mine",
        client_id: item.client_id,
        parsed,
        reply: `Thanks, I'll flag ${name} for the team to check who that appointment belongs to.`,
      },
      { type: "close", reason: "flagged_not_mine" },
    );
  }

  if (parsed.outcome === "question") {
    const answer =
      parsed.answer ||
      `All I have is that the appt with ${name}${
        item.appt_set ? ` was set on ${shortDate(item.appt_set)}` : ""
      }. Did you meet with ${name}? Reply YES or NO.`;
    if (!opts.dryRun && !opts.syntheticItem) {
      await makeActive(supabase, phone, item.client_id, {
        last_touch: touch,
        history: withHistory(answer),
      });
    }
    return finish({ action: "answered", client_id: item.client_id, parsed, reply: answer });
  }

  // Safeguard 3: Confidence floor (0.6 when day given, else settings.min_confidence)
  const minConf = dayGiven ? 0.6 : Number(settings.min_confidence || 0.75);
  if (
    parsed.outcome === "unclear" ||
    parsed.other_client_mentioned ||
    Number(parsed.confidence || 0) < minConf
  ) {
    return clarify(parsed.clarifying_question || defaultAsk);
  }

  const recordMet = async (metDate: string): Promise<HandleReplyResult> => {
    const updates: { appt_dt: string; signed_dt?: string } = { appt_dt: metDate };
    if (parsed.signed === true) updates.signed_dt = parsed.signed_date || metDate;

    const sisuResult = effectiveDryRun
      ? {
          dry_run: true,
          would_write: updates,
          reason: allowed
            ? "dry_run requested"
            : "client not in ALLOWED_CLIENT_IDS (test mode)",
        }
      : await updateSisuClient(item.client_id, updates);

    if (sisuResult.error) {
      return finish({
        action: "sisu_error",
        client_id: item.client_id,
        parsed,
        sisu: sisuResult,
        reply: `Thanks! Got it for ${name}, but SISU didn't accept the update. The team will fix it.`,
      });
    }

    const agreement = agreementLabel(parsed, item);
    const label = (field: string) =>
      field === "appt_dt" ? "Appt met" : `${agreement} signed`;
    const written = sisuResult.dry_run ? updates : sisuResult.written || {};
    const skipped = sisuResult.skipped || {};
    const done = Object.entries(written).map(([f, v]) => `${label(f)} ${shortDate(v)} ✅`);
    const kept = Object.entries(skipped).map(([f, v]) => `${label(f)} ${shortDate(isoDate(v))}`);
    const nextNote = parsed.next_step ? ` Noted: ${parsed.next_step}.` : "";

    let reply: string;
    if (done.length && kept.length) {
      reply = `Got it, SISU updated for ${name}: ${done.join(
        ", ",
      )}. Already in SISU, left as is: ${kept.join(", ")}.${nextNote}`;
    } else if (done.length) {
      reply = `Got it, SISU updated for ${name}: ${done.join(", ")}.${nextNote}`;
    } else {
      reply = `Thanks! SISU already had ${name}'s dates (${kept.join(
        ", ",
      )}), so I left them as is. If those are wrong, let the team know.${nextNote}`;
    }

    const action = done.length ? "updated" : "already_set";

    if (parsed.signed !== true && parsed.signed !== false && !sisuResult.has_signed) {
      const ask = isSeller(item)
        ? `${reply} Did they sign the listing agreement? Reply YES, NO, or SENT (if sent for signature).`
        : `${reply} Did they sign the ${agreementOf(item)}? Reply YES or NO.`;
      if (!opts.dryRun && !opts.syntheticItem) {
        await makeActive(supabase, phone, item.client_id, {
          stage: "ask_signed",
          met_date: metDate,
          known_met: true,
          followups: 0,
          last_touch: touch,
          history: withHistory(ask),
        });
      }
      return finish({
        action: `${action}_asking_signed`,
        client_id: item.client_id,
        parsed,
        sisu: sisuResult,
        reply: ask,
      });
    }

    if (parsed.signed === false && !sisuResult.has_signed) {
      if (listingGoingOut(item, clean, parsed)) {
        return settle(
          {
            action: `${action}_sent_out`,
            client_id: item.client_id,
            parsed,
            sisu: sisuResult,
            reply: `${reply} Thanks! ${MET_FORM_REMINDER}`,
          },
          { type: "close", reason: `${action}_sent_out` },
        );
      }
      return signFollowUp(
        {
          action: `${action}_not_signed`,
          client_id: item.client_id,
          parsed,
          sisu: sisuResult,
          reply: `${reply} I'll check back tomorrow on signing.`,
        },
        metDate,
      );
    }

    return settle(
      { action, client_id: item.client_id, parsed, sisu: sisuResult, reply },
      { type: "close", reason: action },
    );
  };

  if (parsed.outcome === "not_met") {
    const followUp = noMeetFollowupQuestion(item);
    if (!opts.dryRun && !opts.syntheticItem) {
      await makeActive(supabase, phone, item.client_id, {
        stage: "resched_followup",
        followups: 0,
        last_touch: touch,
        history: withHistory(followUp),
      });
    }
    return finish({
      action: "not_met_asking_reason",
      client_id: item.client_id,
      parsed,
      reply: followUp,
    });
  }

  if (parsed.outcome === "rescheduled") {
    if (!parsed.reschedule_date) {
      return clarify(
        parsed.clarifying_question || `Got it. What day is the new appt with ${name}?`,
      );
    }
    if (parsed.reschedule_date <= today.date) {
      if (item.known_met || /\bmet\b|\bmeet\b|\bsigned\b/i.test(agentWords)) {
        parsed.outcome = "met";
        parsed.appt_met_date = parsed.reschedule_date;
        parsed.reschedule_date = null;
      } else {
        return clarify(
          `Did you end up meeting with ${name} on ${shortDate(parsed.reschedule_date)}?`,
        );
      }
    }
  }

  if (parsed.outcome === "met") {
    const metDate = parsed.appt_met_date || (knownDate ? item.appt_date : null);
    if (!metDate) {
      return clarify(
        hasApptDate
          ? `Great! What day did you meet with ${name}? It was scheduled for ${shortDate(
              item.appt_date,
            )} — reply YES if that's right, or the actual day.`
          : `Great! What day did you meet with ${name}? (e.g. today, yesterday, or M/D)`,
      );
    }
    return recordMet(metDate);
  }

  if (parsed.outcome === "rescheduled" && parsed.reschedule_date) {
    return settle(
      {
        action: "rescheduled",
        client_id: item.client_id,
        parsed,
        reply: `Got it, ${name} moved to ${shortDate(
          parsed.reschedule_date,
        )}. I'll check back after that appt.`,
      },
      {
        type: "patch",
        patch: {
          stage: null,
          appt_date: parsed.reschedule_date,
          appt_label: `on ${shortDate(parsed.reschedule_date)}`,
          send_after: eveningOf(
            settings.tz_name,
            settings.evening_hour,
            parsed.reschedule_date,
          ).toISOString(),
          sent_count: 0,
          last_sent_at: null,
          active: false,
          history: [],
          followups: 0,
        },
      },
    );
  }

  if (parsed.outcome === "no_show" || parsed.outcome === "cancelled") {
    if (LOST_RE.test(clean)) {
      return settle(
        {
          action: "lost",
          client_id: item.client_id,
          parsed,
          reply: `Thanks, noted. I'll stop asking about ${name}. Please mark them as lost in SISU.`,
        },
        { type: "close", reason: "lost" },
      );
    }
    const what = parsed.outcome === "no_show" ? "a no-show" : "cancelled";
    return reschedFollowUp({
      action: parsed.outcome,
      client_id: item.client_id,
      parsed,
      reply: `Thanks, noted ${name} as ${what}. I'll check in weekly to see if it gets rescheduled. Reply with the new date anytime, or "lost" if they're no longer working with you.`,
    });
  }

  return clarify(defaultAsk);
}
