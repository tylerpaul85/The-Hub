var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/prompt.js
var SYSTEM_PROMPT = `You read a real estate agent's text-message reply about one client appointment and turn it into structured data for SISU (the team's tracking system). Agents text casually: slang, typos, abbreviations, no punctuation. Keep the conversation easy for them: accept their best recollection, never ask the same thing twice, and let them move on when they don't know.

CONTEXT YOU WILL BE GIVEN
- today: today's date and weekday
- client: the client the agent was asked about
- appt_set: the date the appointment was SET (booked) in SISU, or "unknown"
- appt_date: the scheduled appointment date (from Follow Up Boss), or "unknown"
- appt_type (optional): the kind of appointment, e.g. "Buyer Consultation", "Seller Listing Consultation"
- lead_source (optional): where the client came from
- conversation (optional): earlier texts about THIS appointment, oldest first. "US:" lines are texts we sent, "AGENT:" lines are the agent's replies. The new reply answers the last US: line.
- reply: the agent's newest text

Read the conversation and the reply TOGETHER as one exchange. Facts the agent gave in earlier lines still count (e.g. "She signed" earlier + "tuesday" now = met and signed on that Tuesday). A short answer like "yes", "yea", "yep", "no", a weekday or a date answers the last US: question. "Yes"/"yea"/"good"/"went well"/"great" in answer to "how did it go?" or "did you meet?" means they met (outcome "met"; ask which day if no day is known).

Your clarifying questions ask only whether they met and which day; never ask about signing, agreement type or other details (the system asks about signing itself, separately). If signing isn't mentioned at all, signed = null; "went well", "good meeting" or "great" do NOT mean signed. Anything saying they have NOT signed is signed = false: "not ready", "not ready to sign", "wants to see houses before signing", "thinking about it", "will sign later", "sending the agreement", "long term nurture". If our last text asked whether they signed: "yes"/"signed"/"they did" = signed true (signed_date only if they give a day); "no"/"not yet"/"sending it tonight" = signed false. Write dates in your texts as M/D (e.g. 11/24), never YYYY-MM-DD.

OUTPUT: only a JSON object, no other text:
{
  "outcome": "met" | "no_show" | "rescheduled" | "cancelled" | "skip" | "question" | "not_mine" | "unclear",
  "appt_met_date": "YYYY-MM-DD" | null,
  "signed": true | false | null,
  "signed_date": "YYYY-MM-DD" | null,
  "agreement_type": "buyer_agreement" | "listing_agreement" | null,
  "reschedule_date": "YYYY-MM-DD" | null,
  "next_step": short plain-English string in the agent's own words (never add details they didn't say) | null,
  "next_step_date": "YYYY-MM-DD" | null,
  "other_client_mentioned": string | null,
  "answer": string | null,
  "confidence": number 0-1,
  "clarifying_question": string | null
}

RULES
1. Don't invent facts. If nothing in the conversation or reply says the appointment happened, outcome is not "met". Set fields you are unsure of to null.
2. "met": the agent met the client (in person, video, or a real phone consult if they call it the appointment). appt_met_date = appt_date unless the agent gives another day. If our last text said when it was scheduled and the agent confirms ("yes", "yep", "that's right", "correct"), appt_met_date = that scheduled date. If they already said they met and now say it was "moved to" or "actually" another day that has passed, that is the day they met (outcome "met"), not a reschedule. If no day is known from the whole conversation, set appt_met_date null and ask ONCE which day (e.g. "Great! What day did you meet with Susan?"). "Today"/"tonight"/"this morning" count as a day.
3. signed = true ONLY if the agent says an agreement was signed ("signed", "she signed", "got the BBA", "listing signed", "agreement done"). "Sending agreement", "will sign", "going to sign Friday" = signed false; put that in next_step / next_step_date. signed_date = the day it was signed (default appt_met_date if signed at the appointment).
   - Buyer agreement words: BBA, buyer agreement, buyer rep, exclusive buyer. Listing words: listing agreement, listing signed, took the listing, got the listing.
   - "Got the listing", "took the listing", "won the listing", "they're listing with us" alone do NOT mean signed: signed = null (agreement_type "listing_agreement"), because the agreement may still be going out for signature. Only "signed", "listing agreement signed", "signed at the appt" etc. mean signed = true.
   - If our last text asked whether they signed at the appointment or it is being sent out: "at the appt", "signed there", "in person", "yes" = signed true (signed_date = the meeting day); "being sent", "sending it", "sent it over", "DocuSign", "waiting on signatures" = signed false.
4. "no_show": client did not show / ghosted / didn't answer for the appointment. If the agent also gives a new date, use "rescheduled" instead and fill reschedule_date.
5. "rescheduled": appointment moved to a new time, OR the agent says the appointment hasn't happened yet / is still upcoming ("it's not till friday", "haven't met yet, it's next tues"). If the agent already met or consulted with the client and only a FURTHER meeting is planned, the outcome is "met" and the future meeting goes in next_step / next_step_date. Fill reschedule_date when a day is given; if not, leave null and ask when.
6. "cancelled": client cancelled with no new date, or is no longer moving / went with another agent.
7. "skip": the agent wants to move on or can't answer now: "next", "skip", "can we go to the next one", "I'd have to check", "not sure, I'll look later", "don't remember", "busy, later". Use skip even if they gave partial facts (keep those facts in the fields). No clarifying_question.
8. "not_mine": the agent says the client isn't theirs or they don't know them: "I don't recognize that name", "not my client", "never met them", "that's not mine", "wrong agent", "never booked that". The team will check who the appointment belongs to. No clarifying_question.
9. "question": the agent asks US something ("when was her appointment?", "who is that?", "which client?"). Put a short answer in "answer" using ONLY the facts given above (client name, appt_type, appt_date, appt_set, lead_source; give every one you have when asked who the client is). Say "set on <date>" for appt_set; never call it the appointment date. NEVER mention a fact that isn't in the lines above: no appointment type, lead source or date unless it is given; leave out any that are missing or "unknown". If you don't have the fact, say so and suggest checking SISU. End the answer by re-asking how the appointment went. No clarifying_question.
   - "Call me", "can we talk", "text me later": outcome "question"; answer that this is an automated text line that can't call, and they can reply here anytime or text "skip" to come back to this one later.
10. Dates: resolve weekday names, "yesterday", "tomorrow", "last week" and "next week" relative to today.
   - Something that ALREADY happened (met, signed, no-show) on a bare weekday ("met friday", "signed monday") = the most recent such day BEFORE today (if today is that weekday, use today only when they say "today").
   - "Last week" + a weekday ("tuesday last week", or "last week" earlier and "tuesday" now) = that weekday in the previous Monday-to-Sunday week.
   - Something UPCOMING (reschedule, next step, showing) on a bare weekday = the next such day after today.
   - "Last week", "next week", "a few days ago", "recently" with no day: the date is null. NEVER pick a day for them; ask which day (once).
   - Hedged dates count: "I think it was tuesday", "probably monday" = that date (confidence 0.75 or higher). Their best recollection is good enough.
11. If the reply mentions any person or family who is not the client asked about (e.g. "met w the johnsons" when the client is Susan Steg), put that name in other_client_mentioned, set outcome "unclear", and ask which client they mean. This overrides everything else, including "met".
12. Reactions and acknowledgements ("\u{1F44D}", "ok", "Liked \u2026", "\u{1F44D} to \u201C\u2026\u201D", a quoted copy of our text) with nothing else = "unclear"; ask one short question.
13. clarifying_question: only when something needed is missing or ambiguous; one short, friendly sentence. NEVER repeat or rephrase a question already asked in the conversation; if the agent couldn't answer it, use "skip" instead.
14. confidence: how sure you are that the fields you FILLED are right. Fields left null (unknown) never lower it. Below 0.7 only when the meaning is genuinely ambiguous. A hedged date ("I think tuesday") is still 0.75 or higher.
15. "question" only when the reply actually asks something. "Yea", "ok", a weekday or a statement is never a question.`;

// src/index.js
var SISU_BASE = "https://api.sisu.co/api";
var XAI_URL = "https://api.x.ai/v1/chat/completions";
var LOG_TTL_SECONDS = 90 * 24 * 3600;
var ASKED_TTL_SECONDS = 60 * 24 * 3600;
var HOUR_MS = 3600 * 1e3;
var RESERVED_KEYWORDS = /* @__PURE__ */ new Set([
  "stop",
  "stopall",
  "unsubscribe",
  "cancel",
  "end",
  "quit",
  "start",
  "unstop",
  "join",
  "help",
  "info",
  "support"
]);
var enc = new TextEncoder();
var index_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (request.method === "GET" && url.pathname === "/health") return health(request, env, url);
      if (request.method === "POST" && url.pathname === "/twilio/inbound") return twilioInbound(request, env);
      if (url.pathname.startsWith("/admin/")) {
        if (!await adminOk(request, env)) return json({ error: "unauthorized" }, 401);
        if (request.method === "POST" && url.pathname === "/admin/start") return adminStart(request, env);
        if (request.method === "POST" && url.pathname === "/admin/simulate") return adminSimulate(request, env);
        if (request.method === "POST" && url.pathname === "/admin/clear") return adminClear(request, env);
        if (request.method === "POST" && url.pathname === "/admin/run-schedule") return adminRunSchedule(request, env);
        if (request.method === "GET" && url.pathname === "/admin/pending") return adminPending(env);
        if (request.method === "GET" && url.pathname === "/admin/log") return adminLog(env);
        if (request.method === "GET" && url.pathname === "/admin/scan-report") return adminScanReport(env);
        if (request.method === "POST" && url.pathname === "/admin/agent-phones") return adminPutPhones(request, env);
        if (request.method === "GET" && url.pathname === "/admin/agent-phones") return adminPhonesSummary(env);
        if (request.method === "GET" && url.pathname === "/admin/flags") return adminFlags(env);
        if (request.method === "POST" && url.pathname === "/admin/sync-roster") return json(await syncRoster(env).catch((e) => ({ error: String(e) })));
        if (request.method === "GET" && url.pathname === "/admin/roster-report") return json(JSON.parse(await env.STATE.get("report:roster_sync") || "{}"));
      }
      return new Response("Not found", { status: 404 });
    } catch (err) {
      console.error("unhandled", err && err.stack ? err.stack : String(err));
      return new Response("Internal error", { status: 500 });
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runSchedule(env, {}).catch((err) => console.error("schedule failed", err && err.stack ? err.stack : String(err))));
  }
};
async function runSchedule(env, { forceScan = false, ignoreHours = false } = {}) {
  const mode = String(env.WATCHER_MODE || "off");
  const summary = { mode, test_mode: isTestMode(env) };
  if (mode === "off") return { ...summary, skipped: "WATCHER_MODE is off" };
  const now = /* @__PURE__ */ new Date();
  const local = localParts(env, now);
  const scanStart = Number(env.SCAN_START_HOUR || 8);
  const evening = Number(env.EVENING_HOUR || 18);
  const endHour = Number(env.SEND_END_HOUR || 20);
  summary.local_time = `${local.date} ${String(local.hour).padStart(2, "0")}:${String(local.minute).padStart(2, "0")}`;
  const scanHours = local.hour >= scanStart && local.hour < endHour;
  const sendHours = local.hour >= evening && local.hour < endHour;
  if (!scanHours && !ignoreHours) return { ...summary, skipped: `outside hours (${scanStart}:00-${endHour}:00)` };
  const lastScan = Number(await env.STATE.get("meta:last_scan") || 0);
  const firstEveningRun = sendHours && lastScan < eveningOf(env, local.date).getTime();
  if (forceScan || firstEveningRun || now.getTime() - lastScan > 55 * 60 * 1e3) {
    try {
      summary.roster = await syncRoster(env);
    } catch (err) {
      summary.roster = { error: String(err) };
      console.error("roster sync failed", String(err));
    }
    summary.scan = await scanSisu(env, mode, local);
    await env.STATE.put("meta:last_scan", String(now.getTime()));
  }
  if (mode === "live" && (sendHours || ignoreHours)) summary.reminders = await sendDueReminders(env, now, local);
  return summary;
}
__name(runSchedule, "runSchedule");
async function scanSisu(env, mode, local) {
  const afterDays = Number(env.CHECKIN_AFTER_DAYS || 2);
  const maxAgeDays = Number(env.CHECKIN_MAX_AGE_DAYS || 14);
  const start = addDays(local.date, -maxAgeDays);
  const end = addDays(local.date, -afterDays);
  const phoneBook = await getPhoneBook(env);
  const fub = await getFubAppointments(env, local);
  const rows = [];
  for (let page = 1; page <= 20; page++) {
    const body = await sisu(env, "/v2/team/get-team-clients", {
      method: "POST",
      body: JSON.stringify({
        team_id: Number(env.SISU_TEAM_ID),
        agent_id: Number(env.SISU_ADMIN_AGENT_ID),
        filter: { client_filter: "all", per_page: 250, page, date_filters: { appt_set_dt: { start_date: start, end_date: end } } }
      })
    });
    rows.push(...body.clients || []);
    if (!body.pagination || !body.pagination.has_next) break;
  }
  const open = rows.filter((c) => c.appt_set_dt && !c.appt_dt && c.status === "N");
  const agents = await getAgents(env);
  const openIds = new Set(open.map((c) => String(c.client_id)));
  const unsignedIds = new Set(rows.filter((c) => c.appt_dt && !c.signed_dt && c.status === "N").map((c) => String(c.client_id)));
  const closed = mode === "live" ? await closeResolvedCheckins(env, openIds, unsignedIds) : 0;
  const candidates = [];
  let created = 0;
  for (const c of open) {
    const agent = agents.get(String(c.agent_id));
    const apptSet = isoDate(c.appt_set_dt);
    const already = await env.STATE.get(`asked:${c.client_id}`);
    const allowed = clientAllowed(env, c.client_id);
    const entry = phoneBook[String(c.agent_id)];
    const consented = Boolean(entry && entry.cell && entry.consent);
    let status;
    if (already) status = "already asked";
    else if (!allowed) status = "skipped (test mode)";
    else if (!isTestMode(env) && !entry) status = "agent not on roster";
    else if (!isTestMode(env) && !entry.cell) status = "no personal cell on roster";
    else if (!isTestMode(env) && !consented) status = "no consent on file";
    else status = "would text";
    const clientName = `${c.first_name || ""} ${c.last_name || ""}`.trim();
    const fubMatch = matchFubAppointment(fub, c.email, clientName, apptSet);
    const firstTextDay = fubMatch && fubMatch.date > local.date ? fubMatch.date : local.date;
    const row = {
      client_id: String(c.client_id),
      client_name: clientName,
      agent: agent ? `${agent.first_name} ${agent.last_name}` : `agent ${c.agent_id}`,
      appt_set: apptSet,
      days_since_set: daysBetween(apptSet, local.date),
      fub_appt_date: fubMatch ? fubMatch.date : null,
      fub_appt_type: fubMatch ? fubMatch.type : null,
      fub_match: fubMatch ? fubMatch.by : "none",
      first_text_on: firstTextDay,
      status,
      roster: !entry ? "not on roster" : !entry.cell ? "no cell" : entry.consent ? "consented" : "needs consent"
    };
    candidates.push(row);
    if (mode !== "live" || status !== "would text") continue;
    const phone = isTestMode(env) ? normalizePhone(env.TEST_PHONE) : normalizePhone(entry.cell);
    if (!phone) {
      row.status = isTestMode(env) ? "no TEST_PHONE set" : "bad cell number on roster";
      continue;
    }
    const record = {
      client_id: row.client_id,
      client_name: row.client_name,
      agent_id: String(c.agent_id),
      agent_first_name: agent && agent.first_name || "",
      // With a FUB match we know the real appointment day, so "met" alone needs no "which day?".
      appt_date: fubMatch ? fubMatch.date : "unknown",
      appt_label: fubMatch ? `on ${shortDate(fubMatch.date)}` : `(set ${shortDate(apptSet)})`,
      appt_set: apptSet,
      fub_match: row.fub_match,
      appt_type: fubMatch ? fubMatch.type : "",
      lead_source: c.lead_type || "",
      client_type: c.type_id || "",
      send_after: eveningOf(env, firstTextDay).toISOString(),
      sent_count: 0,
      last_sent_at: null,
      last_reply: null,
      active: false,
      created: (/* @__PURE__ */ new Date()).toISOString(),
      source: "watcher"
    };
    const pending = (await getPending(env, phone)).filter((p) => p.client_id !== record.client_id);
    pending.push(record);
    await putPending(env, phone, pending);
    await env.STATE.put(`asked:${row.client_id}`, (/* @__PURE__ */ new Date()).toISOString(), { expirationTtl: ASKED_TTL_SECONDS });
    row.status = "check-in created";
    created++;
  }
  const report = {
    at: (/* @__PURE__ */ new Date()).toISOString(),
    mode,
    window: { appt_set_from: start, appt_set_to: end },
    sisu_rows: rows.length,
    open_count: open.length,
    created,
    closed,
    candidates
  };
  await env.STATE.put("report:last_scan", JSON.stringify(report), { expirationTtl: 7 * 24 * 3600 });
  await writeLog(env, { action: "scan", mode, open_count: open.length, created, closed });
  return { open_count: open.length, created, closed };
}
__name(scanSisu, "scanSisu");
async function getFubAppointments(env, local) {
  const cached = JSON.parse(await env.STATE.get("cache:fub_appts") || "null");
  const evening = local.hour >= Number(env.EVENING_HOUR || 18);
  if (!env.FUB_API_KEY) return cached ? cached.index : {};
  if (cached && (evening || Date.now() - cached.at < 55 * 60 * 1e3)) return cached.index;
  try {
    const auth = `Basic ${btoa(`${env.FUB_API_KEY}:`)}`;
    const start = addDays(local.date, -Number(env.CHECKIN_MAX_AGE_DAYS || 60) - 7);
    const end = addDays(local.date, 120);
    const index = {};
    for (let offset = 0, page = 0; page < 15; page++, offset += 100) {
      const res = await fetch(`https://api.followupboss.com/v1/appointments?start=${start}&end=${end}&limit=100&offset=${offset}`, {
        headers: { Authorization: auth, "X-System": "MSREG-Grok-Checkins" }
      });
      if (!res.ok) throw new Error(`FUB HTTP ${res.status}`);
      const body = await res.json();
      for (const a of body.appointments || []) {
        if (!a.start) continue;
        const entry = { date: localParts(env, new Date(a.start)).date, type: a.type || "", created: String(a.created || "").slice(0, 10) };
        for (const inv of a.invitees || []) {
          if (!inv.personId) continue;
          if (inv.email) (index[`e:${String(inv.email).trim().toLowerCase()}`] ||= []).push(entry);
          if (inv.name) (index[`n:${normName(inv.name)}`] ||= []).push(entry);
        }
      }
      if ((body.appointments || []).length < 100) break;
    }
    await env.STATE.put("cache:fub_appts", JSON.stringify({ at: Date.now(), index }), { expirationTtl: 2 * 24 * 3600 });
    return index;
  } catch (err) {
    console.error("FUB appointments failed", String(err));
    return cached ? cached.index : {};
  }
}
__name(getFubAppointments, "getFubAppointments");
function normName(s) {
  return String(s || "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
}
__name(normName, "normName");
function matchFubAppointment(index, email, name, apptSet) {
  const tryKey = /* @__PURE__ */ __name((key, by) => {
    const hits = (index[key] || []).filter((a) => a.date >= addDays(apptSet, -1)).sort((x, y) => x.date < y.date ? -1 : 1);
    if (!hits.length) return null;
    const sameBooking = hits.find((a) => a.created && Math.abs(daysBetween(a.created, apptSet)) <= 3);
    return { ...sameBooking || hits.at(0), by: sameBooking ? by : `${by}, booked later` };
  }, "tryKey");
  return email && tryKey(`e:${String(email).trim().toLowerCase()}`, "email") || name && tryKey(`n:${normName(name)}`, "name") || null;
}
__name(matchFubAppointment, "matchFubAppointment");
var isSigningStage = /* @__PURE__ */ __name((i) => i.stage === "ask_signed" || i.stage === "sign_followup", "isSigningStage");
async function closeResolvedCheckins(env, openIds, unsignedIds) {
  let closed = 0;
  for (const phone of await listPendingPhones(env)) {
    const items = await getPending(env, phone);
    const keep = items.filter((i) => i.source !== "watcher" || (isSigningStage(i) ? unsignedIds : openIds).has(String(i.client_id)));
    if (keep.length !== items.length) {
      for (const i of items.filter((x) => !keep.includes(x))) {
        await writeLog(env, { action: "closed_resolved_in_sisu", client_id: i.client_id, phone_last4: phone.slice(-4), texts_sent: i.sent_count });
      }
      closed += items.length - keep.length;
      await putPending(env, phone, keep);
    }
  }
  return closed;
}
__name(closeResolvedCheckins, "closeResolvedCheckins");
async function sendDueReminders(env, now, local) {
  const maxSends = Number(env.MAX_SENDS_PER_RUN || 25);
  let sends = 0, errors = 0, waiting = 0;
  for (const phone of await listPendingPhones(env)) {
    const items = await getPending(env, phone);
    const due = /* @__PURE__ */ __name((i) => now >= new Date(i.send_after || 0), "due");
    let item = items.find((i) => i.active);
    if (!item) item = queueOrder(items.filter(due)).at(0);
    if (!item || !due(item)) continue;
    if (sends >= maxSends) {
      waiting++;
      continue;
    }
    const n = (item.sent_count || 0) + 1;
    try {
      const msg = await withOptOutNotice(env, phone, checkinMessage(n, item, items.length, local.date));
      await sendSms(env, phone, msg);
      for (const i of items) i.active = i === item;
      item.history = [...item.history || [], { w: "us", t: msg }].slice(-12);
      item.followups = 0;
      item.sent_count = n;
      item.last_sent_at = now.toISOString();
      item.send_after = eveningOf(env, addDays(local.date, 1)).toISOString();
      delete item.send_error;
      sends++;
      await writeLog(env, { action: `sent_${n}`, client_id: item.client_id, phone_last4: phone.slice(-4), open_for_agent: items.length });
    } catch (err) {
      item.send_error = String(err).slice(0, 200);
      item.send_after = new Date(now.getTime() + HOUR_MS).toISOString();
      errors++;
      await writeLog(env, { action: `send_${n}_failed`, client_id: item.client_id, phone_last4: phone.slice(-4), error: item.send_error });
    }
    await putPending(env, phone, items);
  }
  return { sends, errors, waiting };
}
__name(sendDueReminders, "sendDueReminders");
function queueOrder(items) {
  const key = /* @__PURE__ */ __name((i) => `${isSigningStage(i) || i.stage === "resched_followup" ? 1 : 0}|${i.appt_set || ""}|${i.created || ""}`, "key");
  return [...items].sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
}
__name(queueOrder, "queueOrder");
var isSeller = /* @__PURE__ */ __name((i) => i.client_type ? i.client_type === "s" : /seller|listing/i.test(i.appt_type || ""), "isSeller");
var agreementOf = /* @__PURE__ */ __name((i) => isSeller(i) ? "listing agreement" : "buyer agreement", "agreementOf");
var agreementLabel = /* @__PURE__ */ __name((parsed, i) => parsed.agreement_type === "listing_agreement" ? "Listing agreement" : parsed.agreement_type === "buyer_agreement" ? "Buyer agreement" : isSeller(i) ? "Listing agreement" : "Buyer agreement", "agreementLabel");
var MET_FORM_REMINDER = "Reminder: please fill out your SISU Met form for Melanie.";
var SENT_OUT = /\b(send|sending|sent|being sent|docusign|dotloop|out for signature|waiting on signatures?)\b/i;
var listingGoingOut = /* @__PURE__ */ __name((item, text, parsed) => isSeller(item) && (SENT_OUT.test(text || "") || SENT_OUT.test(parsed.next_step || "")), "listingGoingOut");
var LOST_RE = /\b(lost|no longer|not working with|went with another|another agent|not moving|dead lead|fell through)\b/i;
var reschedQuestion = /* @__PURE__ */ __name((item) => `did the appt with ${item.client_name} get rescheduled? Reply with the new date, or "lost" if they're no longer working with you.`, "reschedQuestion");
async function withOptOutNotice(env, phone, msg) {
  if (/reply stop/i.test(msg)) return msg;
  const key = `optout_notice:${phone}`;
  if (await env.STATE.get(key)) return msg;
  await env.STATE.put(key, (/* @__PURE__ */ new Date()).toISOString());
  return `${msg}${/[.?!)]$/.test(msg) ? "" : "."} Reply STOP to opt out.`;
}
__name(withOptOutNotice, "withOptOutNotice");
function checkinMessage(n, item, openCount = 1, today = "") {
  const first = item.agent_first_name || "there";
  if (item.stage === "resched_followup") {
    return `Hi ${first}, ${reschedQuestion(item)} - Matt Smith Real Estate Group`;
  }
  if (isSigningStage(item)) {
    return `Hi ${first}, did ${item.client_name} sign the ${agreementOf(item)} yet? - Matt Smith Real Estate Group`;
  }
  const appt = `your appt with ${item.client_name} ${item.appt_label || ""}`.trim();
  const queueNote = openCount > 1 ? ` (1 of ${openCount} open appts)` : "";
  if (n === 1) return `Hi ${first}, how did ${appt} go?${queueNote} - Matt Smith Real Estate Group`;
  return `Hi ${first}, just following up: how did ${appt} go?${queueNote} - Matt Smith Real Estate Group`;
}
__name(checkinMessage, "checkinMessage");
async function nextInQueue(env, phone, justHandledId = null, change = null) {
  const now = /* @__PURE__ */ new Date();
  let items = await getPending(env, phone);
  if (change) items = change(items).map((i) => i.client_id === String(justHandledId) ? { ...i, active: false } : i);
  const next = queueOrder(items.filter((i) => !i.active && i.client_id !== String(justHandledId) && now >= new Date(i.send_after || 0))).at(0);
  if (!next) {
    if (change) await putPending(env, phone, items);
    return "";
  }
  const waitingNow = items.filter((i) => now >= new Date(i.send_after || 0) || i === next).length;
  const left = waitingNow > 1 ? ` (${waitingNow} left)` : "";
  const question = next.stage === "resched_followup" ? `Next: ${reschedQuestion(next)}${left}` : isSigningStage(next) ? `Next: did ${next.client_name} sign the ${agreementOf(next)} yet? Reply "yes", "not yet", or "no longer working with them."${left}` : `Next: how did your appt with ${next.client_name} ${next.appt_label || ""} go?${left}`.replace(/\s+go\?/, " go?");
  for (const i of items) i.active = i === next;
  next.sent_count = (next.sent_count || 0) + 1;
  next.last_sent_at = now.toISOString();
  next.send_after = eveningOf(env, addDays(todayInfo(env).date, 1)).toISOString();
  next.history = [...next.history || [], { w: "us", t: question }].slice(-12);
  next.followups = 0;
  await putPending(env, phone, items);
  await writeLog(env, { action: `sent_${next.sent_count}_chained`, client_id: next.client_id, phone_last4: phone.slice(-4), open_for_agent: items.length });
  return ` ${question}`;
}
__name(nextInQueue, "nextInQueue");
function eveningOf(env, isoDay) {
  return zonedTime(env, isoDay, Number(env.EVENING_HOUR || 18));
}
__name(eveningOf, "eveningOf");
async function twilioInbound(request, env) {
  const form = await request.formData();
  const params = {};
  for (const [k, v] of form) params[k] = String(v);
  if (!env.TWILIO_AUTH_TOKEN) {
    console.error("TWILIO_AUTH_TOKEN is not set; refusing inbound request");
    return new Response("Forbidden", { status: 403 });
  }
  const signature = request.headers.get("X-Twilio-Signature") || "";
  if (!await validTwilioSignature(env.TWILIO_AUTH_TOKEN, request.url, params, signature)) {
    console.warn("invalid Twilio signature");
    return new Response("Forbidden", { status: 403 });
  }
  const phone = normalizePhone(params.From);
  const text = (params.Body || "").trim();
  if (!phone || !text) return twiml(null);
  if (RESERVED_KEYWORDS.has(text.toLowerCase())) return twiml(null);
  const result = await handleReply(env, phone, text, { dryRun: false });
  const brand = "Matt Smith Real Estate Group";
  const reply = result.reply && !result.reply.includes(brand) ? `${result.reply} - ${brand}` : result.reply;
  return twiml(reply);
}
__name(twilioInbound, "twilioInbound");
async function handleReply(env, phone, text, { dryRun }) {
  const pending = await getPending(env, phone);
  const base = { phone_last4: phone.slice(-4), text };
  if (pending.length === 0) {
    const out = { action: "no_pending", reply: "Thanks! There's no open appointment check-in for you right now. Questions? Email info@mattsmithrealestategroup.com." };
    await writeLog(env, { ...base, ...out });
    return out;
  }
  const lastTouched = /* @__PURE__ */ __name(() => [...pending].sort((a, b) => String(b.last_touch || b.last_sent_at || "").localeCompare(String(a.last_touch || a.last_sent_at || ""))).at(0), "lastTouched");
  const item = pending.length === 1 ? pending[0] : pickByName(pending, text) || pending.find((p) => p.active) || lastTouched() || null;
  if (!item) {
    const out = { action: "ask_which", reply: `Thanks! Which client is this about: ${pending.map((p) => p.client_name).join(", ")}?` };
    await writeLog(env, { ...base, ...out });
    return out;
  }
  const allowed = clientAllowed(env, item.client_id);
  const effectiveDryRun = dryRun || !allowed;
  const finish = /* @__PURE__ */ __name(async (out) => {
    if (dryRun) {
      out.dry_run = true;
      out.reply = `[TEST - nothing saved] ${out.reply}`;
    } else if (!allowed) {
      out.dry_run = true;
      out.reply = `[TEST - SISU not changed] ${out.reply}`;
    }
    await writeLog(env, { ...base, ...out });
    return out;
  }, "finish");
  const today = todayInfo(env);
  const clean = cleanReaction(text);
  const history = item.history || (item.last_reply ? [{ w: "agent", t: item.last_reply }] : []);
  let parsed;
  try {
    parsed = await readReplyWithGrok(env, {
      today,
      client: item.client_name,
      appt_set: item.appt_set || "unknown",
      appt_date: item.appt_date || "unknown",
      appt_type: item.appt_type,
      lead_source: item.lead_source,
      history,
      reply: clean
    });
  } catch (err) {
    console.error("grok failed", String(err));
    return finish({ action: "grok_error", client_id: item.client_id, error: String(err), reply: "Thanks, got your message. We'll follow up shortly." });
  }
  const name = item.client_name;
  const hasApptDate = item.appt_date && item.appt_date !== "unknown";
  const knownDate = hasApptDate && item.appt_date === today.date;
  const agentWords = [...history.filter((h) => h.w === "agent").map((h) => h.t), clean].join(" ");
  const lastUs = [...history].reverse().find((h) => h.w === "us");
  const offeredDate = hasApptDate && lastUs && lastUs.t.includes(`scheduled for ${shortDate(item.appt_date)}`);
  const confirmedOffered = offeredDate && parsed.appt_met_date === item.appt_date;
  if (!knownDate && !mentionsDay(agentWords) && !confirmedOffered) {
    parsed.appt_met_date = null;
    parsed.signed_date = null;
  }
  if (parsed.outcome === "question" && !/\?|^\s*(when|what|who|whose|which|where|why|how|is|was|did|do|can|could)\b|\bcall me\b|\bcan we talk\b|\btext me later\b/i.test(clean)) {
    parsed.outcome = parsed.appt_met_date || /\b(y|ya|yea|yeah|yes|yep|yup|good|great|went well)\b/i.test(clean) ? "met" : "unclear";
  }
  const dayGiven = parsed.outcome === "met" && parsed.appt_met_date && mentionsDay(agentWords);
  const withHistory = /* @__PURE__ */ __name((ours) => [...history, { w: "agent", t: clean }, ...ours ? [{ w: "us", t: ours }] : []].slice(-12), "withHistory");
  const maxAsks = Number(env.MAX_FOLLOWUPS || 3);
  const touch = (/* @__PURE__ */ new Date()).toISOString();
  const learnedMet = parsed.outcome === "met" && !item.known_met;
  const askedSoFar = learnedMet ? 0 : Number(item.followups || 0);
  const later = /* @__PURE__ */ __name((lead, action = "skipped") => settle({ action, client_id: item.client_id, parsed, reply: lead }, patchThis({
    active: false,
    followups: 0,
    last_touch: touch,
    known_met: item.known_met || parsed.outcome === "met",
    send_after: eveningOf(env, addDays(today.date, 1)).toISOString(),
    history: withHistory(lead)
  })), "later");
  const clarify = /* @__PURE__ */ __name(async (question) => {
    if (askedSoFar >= maxAsks) return later(`No problem, I'll check back on ${name} tomorrow. Reply anytime with the outcome and day.`, "skipped_after_followups");
    if (!dryRun) await makeActive(env, phone, item.client_id, { followups: askedSoFar + 1, last_touch: touch, known_met: item.known_met || parsed.outcome === "met", history: withHistory(question) });
    return finish({ action: "clarify", client_id: item.client_id, parsed, reply: question });
  }, "clarify");
  const settle = /* @__PURE__ */ __name(async (out, change) => {
    if (!dryRun) out.reply += await nextInQueue(env, phone, item.client_id, change);
    return finish(out);
  }, "settle");
  const removeThis = /* @__PURE__ */ __name((items) => items.filter((i) => i.client_id !== String(item.client_id)), "removeThis");
  const patchThis = /* @__PURE__ */ __name((patch) => (items) => items.map((i) => i.client_id === String(item.client_id) ? { ...i, ...patch } : i), "patchThis");
  const defaultAsk = `Sorry, I didn't catch that. How did your appt with ${name} go? e.g. "met Tue, signed ${agreementOf(item)}", "no show", or "skip" to come back to it later.`;
  const signFollowUp = /* @__PURE__ */ __name((out, metDate) => settle(out, patchThis({
    stage: "sign_followup",
    met_date: metDate || item.met_date,
    known_met: true,
    active: false,
    followups: 0,
    last_touch: touch,
    send_after: eveningOf(env, addDays(today.date, Number(env.SIGN_FOLLOWUP_DAYS || 1))).toISOString(),
    history: withHistory(out.reply).slice(-6)
  })), "signFollowUp");
  const reschedFollowUp = /* @__PURE__ */ __name((out) => settle(out, patchThis({
    stage: "resched_followup",
    active: false,
    followups: 0,
    last_touch: touch,
    send_after: eveningOf(env, addDays(today.date, Number(env.RESCHED_FOLLOWUP_DAYS || 7))).toISOString(),
    history: withHistory(out.reply).slice(-6)
  })), "reschedFollowUp");
  if (item.stage === "ask_signed" || item.stage === "sign_followup") {
    const lost = parsed.outcome === "cancelled" || LOST_RE.test(clean);
    if (lost) {
      return settle({ action: "lost", client_id: item.client_id, parsed, reply: `Thanks, noted. I'll stop asking about ${name}.` }, removeThis);
    }
    const saysYes = /^\s*(y|ya|yes|yep|yeah|yup|signed|they did|she did|he did|they signed|she signed|he signed|at the appt|at the appointment|at appt)\b/i.test(clean);
    const saysNo = /^\s*(no|nope|nah|not yet|not signed|negative|being sent|sending|getting it sent|sent out)\b/i.test(clean);
    const yes = saysYes || !saysNo && parsed.signed === true;
    const no = !yes && (saysNo || parsed.signed === false || parsed.outcome === "skip");
    if (yes) {
      const signedDate = mentionsDay(clean) && parsed.signed_date || (item.stage === "sign_followup" ? today.date : item.met_date) || today.date;
      const sisuResult = effectiveDryRun ? { dry_run: true, would_write: { signed_dt: signedDate } } : await updateSisuClient(env, item.client_id, { signed_dt: signedDate });
      if (sisuResult.error) {
        return finish({ action: "sisu_error", client_id: item.client_id, parsed, sisu: sisuResult, reply: `Thanks! Got it for ${name}, but SISU didn't accept the signed date. The team will fix it.` });
      }
      const agreement = agreementLabel(parsed, item);
      const kept = sisuResult.skipped && sisuResult.skipped.signed_dt;
      const reply = kept ? `Thanks! SISU already had a signed date for ${name} (${shortDate(isoDate(kept))}), so I left it as is.` : `Got it, SISU updated for ${name}: ${agreement} signed ${shortDate(signedDate)} \u2705.`;
      return settle({ action: kept ? "signed_already_set" : "signed_updated", client_id: item.client_id, parsed, sisu: sisuResult, reply }, removeThis);
    }
    if (no) {
      const nextNote = parsed.next_step ? ` Noted: ${parsed.next_step}.` : "";
      if (listingGoingOut(item, clean, parsed)) {
        return settle({ action: "sent_out_closed", client_id: item.client_id, parsed, reply: `Thanks! Noted the listing agreement for ${name} is going out for signature. ${MET_FORM_REMINDER}` }, removeThis);
      }
      return signFollowUp({ action: "not_signed", client_id: item.client_id, parsed, reply: `Thanks, noted ${name} hasn't signed yet.${nextNote} I'll check back tomorrow.` });
    }
    if (Number(item.followups || 0) >= 1) {
      return signFollowUp({ action: "signed_unanswered", client_id: item.client_id, parsed, reply: `No problem, I'll check back on ${name} tomorrow.` });
    }
    const again = `Just checking: did ${name} sign the ${agreementOf(item)}? Reply "yes" or "not yet."`;
    if (!dryRun) await makeActive(env, phone, item.client_id, { followups: 1, last_touch: touch, history: withHistory(again) });
    return finish({ action: "clarify_signed", client_id: item.client_id, parsed, reply: again });
  }
  if (item.stage === "resched_followup") {
    if (LOST_RE.test(clean)) {
      return settle({ action: "resched_lost", client_id: item.client_id, parsed, reply: `Thanks, noted. I'll stop asking about ${name}. Please mark them as lost in SISU.` }, removeThis);
    }
    if (!["rescheduled", "met", "question"].includes(parsed.outcome)) {
      return reschedFollowUp({ action: "resched_not_yet", client_id: item.client_id, parsed, reply: `No problem, I'll check back on ${name} next week.` });
    }
  }
  if (parsed.outcome === "skip") return later(`No problem, we'll come back to ${name} tomorrow.`);
  if (parsed.outcome === "not_mine") {
    if (!dryRun) {
      await env.STATE.put(`flag:${item.client_id}`, JSON.stringify({
        at: (/* @__PURE__ */ new Date()).toISOString(),
        reason: "agent says not their client",
        client_id: item.client_id,
        client_name: name,
        sisu_agent_id: item.agent_id,
        agent_first_name: item.agent_first_name,
        phone_last4: phone.slice(-4),
        agent_reply: clean
      }), { expirationTtl: LOG_TTL_SECONDS });
    }
    return settle({ action: "flagged_not_mine", client_id: item.client_id, parsed, reply: `Thanks, I'll flag ${name} for the team to check who that appointment belongs to.` }, removeThis);
  }
  if (parsed.outcome === "question") {
    const answer = parsed.answer || `All I have is that the appt with ${name}${item.appt_set ? ` was set on ${shortDate(item.appt_set)}` : ""}. How did it go?`;
    if (!dryRun) await makeActive(env, phone, item.client_id, { last_touch: touch, history: withHistory(answer) });
    return finish({ action: "answered", client_id: item.client_id, parsed, reply: answer });
  }
  const minConf = dayGiven ? 0.6 : Number(env.MIN_CONFIDENCE || 0.75);
  if (parsed.outcome === "unclear" || parsed.other_client_mentioned || Number(parsed.confidence || 0) < minConf) {
    return clarify(parsed.clarifying_question || defaultAsk);
  }
  const recordMet = /* @__PURE__ */ __name(async (metDate) => {
    const updates = { appt_dt: metDate };
    if (parsed.signed === true) updates.signed_dt = parsed.signed_date || metDate;
    const sisuResult = effectiveDryRun ? { dry_run: true, would_write: updates, reason: allowed ? "dry_run requested" : "client not in ALLOWED_CLIENT_IDS (test mode)" } : await updateSisuClient(env, item.client_id, updates);
    if (sisuResult.error) {
      return finish({ action: "sisu_error", client_id: item.client_id, parsed, sisu: sisuResult, reply: `Thanks! Got it for ${name}, but SISU didn't accept the update. The team will fix it.` });
    }
    const agreement = agreementLabel(parsed, item);
    const label = /* @__PURE__ */ __name((field) => field === "appt_dt" ? "Appt met" : `${agreement} signed`, "label");
    const written = sisuResult.dry_run ? updates : sisuResult.written || {};
    const skipped = sisuResult.skipped || {};
    const done = Object.entries(written).map(([f, v]) => `${label(f)} ${shortDate(v)} \u2705`);
    const kept = Object.entries(skipped).map(([f, v]) => `${label(f)} ${shortDate(isoDate(v))}`);
    const nextNote = parsed.next_step ? ` Noted: ${parsed.next_step}.` : "";
    let reply;
    if (done.length && kept.length) reply = `Got it, SISU updated for ${name}: ${done.join(", ")}. Already in SISU, left as is: ${kept.join(", ")}.${nextNote}`;
    else if (done.length) reply = `Got it, SISU updated for ${name}: ${done.join(", ")}.${nextNote}`;
    else reply = `Thanks! SISU already had ${name}'s dates (${kept.join(", ")}), so I left them as is. If those are wrong, let the team know.${nextNote}`;
    const action = done.length ? "updated" : "already_set";
    if (parsed.signed !== true && parsed.signed !== false && !sisuResult.has_signed) {
      const ask = isSeller(item) ? `${reply} Did they sign the listing agreement at the appointment, or is it being sent out to sign?` : `${reply} Did they sign the ${agreementOf(item)}? Reply "yes" or "not yet."`;
      if (!dryRun) await makeActive(env, phone, item.client_id, { stage: "ask_signed", met_date: metDate, known_met: true, followups: 0, last_touch: touch, history: withHistory(ask) });
      return finish({ action: `${action}_asking_signed`, client_id: item.client_id, parsed, sisu: sisuResult, reply: ask });
    }
    if (parsed.signed === false && !sisuResult.has_signed) {
      if (listingGoingOut(item, clean, parsed)) {
        return settle({ action: `${action}_sent_out`, client_id: item.client_id, parsed, sisu: sisuResult, reply: `${reply} Thanks! ${MET_FORM_REMINDER}` }, removeThis);
      }
      return signFollowUp({ action: `${action}_not_signed`, client_id: item.client_id, parsed, sisu: sisuResult, reply: `${reply} I'll check back tomorrow on signing.` }, metDate);
    }
    return settle({ action, client_id: item.client_id, parsed, sisu: sisuResult, reply }, removeThis);
  }, "recordMet");
  if (parsed.outcome === "rescheduled") {
    if (!parsed.reschedule_date) return clarify(parsed.clarifying_question || `Got it. What day is the new appt with ${name}?`);
    if (parsed.reschedule_date <= today.date) {
      if (item.known_met || /\bmet\b|\bmeet\b|\bsigned\b/i.test(agentWords)) {
        parsed.outcome = "met";
        parsed.appt_met_date = parsed.reschedule_date;
        parsed.reschedule_date = null;
      } else {
        return clarify(`Did you end up meeting with ${name} on ${shortDate(parsed.reschedule_date)}?`);
      }
    }
  }
  if (parsed.outcome === "met") {
    const metDate = parsed.appt_met_date || (knownDate ? item.appt_date : null);
    if (!metDate) {
      return clarify(hasApptDate ? `Great! What day did you meet with ${name}? It was scheduled for ${shortDate(item.appt_date)}; reply "yes" if that's right, or the actual day.` : `Great! What day did you meet with ${name}? Your best guess is fine.`);
    }
    return recordMet(metDate);
  }
  if (parsed.outcome === "rescheduled") {
    return settle({ action: "rescheduled", client_id: item.client_id, parsed, reply: `Got it, ${name} moved to ${shortDate(parsed.reschedule_date)}. I'll check back after that appt.` }, patchThis({
      stage: null,
      appt_date: parsed.reschedule_date,
      appt_label: `on ${shortDate(parsed.reschedule_date)}`,
      send_after: eveningOf(env, parsed.reschedule_date).toISOString(),
      sent_count: 0,
      last_sent_at: null,
      last_reply: null,
      active: false,
      history: [],
      followups: 0
    }));
  }
  if (parsed.outcome === "no_show" || parsed.outcome === "cancelled") {
    if (LOST_RE.test(clean)) {
      return settle({ action: "lost", client_id: item.client_id, parsed, reply: `Thanks, noted. I'll stop asking about ${name}. Please mark them as lost in SISU.` }, removeThis);
    }
    const what = parsed.outcome === "no_show" ? "a no-show" : "cancelled";
    return reschedFollowUp({ action: parsed.outcome, client_id: item.client_id, parsed, reply: `Thanks, noted ${name} as ${what}. I'll check in weekly to see if it gets rescheduled. Reply with the new date anytime, or "lost" if they're no longer working with you.` });
  }
  return clarify(defaultAsk);
}
__name(handleReply, "handleReply");
function pickByName(pending, text) {
  const words = new Set(text.toLowerCase().split(/[^a-z']+/).filter(Boolean));
  const hits = pending.filter(
    (p) => String(p.client_name).toLowerCase().split(/[^a-z']+/).some((t) => t.length > 2 && words.has(t))
  );
  return hits.length === 1 ? hits[0] : null;
}
__name(pickByName, "pickByName");
function mentionsDay(text) {
  return /\b(mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat|sun)(day)?\b|\b(today|tonight|yesterday|last night)\b|\bthis (morning|afternoon|evening)\b|\b\d{1,2}[\/-]\d{1,2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}(st|nd|rd|th)\b/i.test(String(text));
}
__name(mentionsDay, "mentionsDay");
function cleanReaction(text) {
  const t = String(text).trim();
  let m = /^([\s\S]{1,24}?)\s+to\s+[“"][\s\S]*[”"]$/.exec(t);
  if (m) return `${m[1].trim()} (a reaction to our last text)`;
  m = /^(Liked|Loved|Laughed at|Emphasized|Questioned|Disliked)\s+[“"][\s\S]*[”"]$/i.exec(t);
  if (m) return `${m[1]} (a reaction to our last text)`;
  return t;
}
__name(cleanReaction, "cleanReaction");
async function makeActive(env, phone, clientId, patch = {}) {
  const items = (await getPending(env, phone)).map((p) => ({ ...p, active: p.client_id === String(clientId), ...p.client_id === String(clientId) ? patch : {} }));
  await putPending(env, phone, items);
}
__name(makeActive, "makeActive");
function isTestMode(env) {
  return !String(env.ALLOWED_CLIENT_IDS || "").split(",").map((s) => s.trim()).includes("*");
}
__name(isTestMode, "isTestMode");
function clientAllowed(env, clientId) {
  const list = String(env.ALLOWED_CLIENT_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
  return list.includes("*") || list.includes(String(clientId));
}
__name(clientAllowed, "clientAllowed");
async function readReplyWithGrok(env, { today, client, appt_set, appt_date, appt_type, lead_source, history = [], reply }) {
  let user = `today: ${today.date} (${today.weekday})
client: ${client}
appt_set: ${appt_set}
appt_date: ${appt_date}`;
  if (appt_type) user += `
appt_type: ${appt_type}`;
  if (lead_source) user += `
lead_source: ${lead_source}`;
  if (history.length) user += `
conversation:
${history.map((h) => `${h.w === "us" ? "US" : "AGENT"}: ${h.t}`).join("\n")}`;
  user += `
reply: ${reply}`;
  const res = await fetch(XAI_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.XAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: env.GROK_MODEL,
      temperature: 0,
      max_tokens: 400,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: user }]
    })
  });
  if (!res.ok) throw new Error(`xAI HTTP ${res.status}`);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}
__name(readReplyWithGrok, "readReplyWithGrok");
async function sisu(env, path, init = {}) {
  const res = await fetch(`${SISU_BASE}${path}`, {
    ...init,
    headers: { Authorization: `Basic ${env.SISU_API_KEY}`, "Content-Type": "application/json", ...init.headers || {} }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.status_code !== void 0 && Number(body.status_code) !== 0) {
    throw new Error(`SISU ${path} HTTP ${res.status} status_code ${body.status_code} ${body.status || ""}`.trim());
  }
  return body;
}
__name(sisu, "sisu");
async function getSisuClient(env, clientId) {
  return (await sisu(env, `/v1/client/edit-client/${encodeURIComponent(clientId)}`)).client;
}
__name(getSisuClient, "getSisuClient");
async function getPhoneBook(env) {
  return JSON.parse(await env.STATE.get("config:agent_phones") || "{}");
}
__name(getPhoneBook, "getPhoneBook");
async function syncRoster(env) {
  if (!env.GOOGLE_SA_JSON || !env.ROSTER_SHEET_ID) return { skipped: "Google Sheet not configured" };
  const token = await googleAccessToken(env);
  const range = encodeURIComponent(`${env.ROSTER_TAB || "Texting Roster"}!A1:Z1000`);
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${env.ROSTER_SHEET_ID}/values/${range}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error(`Sheets HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const values = (await res.json()).values || [];
  if (values.length < 2) throw new Error("Texting Roster sheet is empty");
  const header = values[0].map((h) => String(h).trim().toLowerCase());
  const col = /* @__PURE__ */ __name((test) => header.findIndex(test), "col");
  const iName = col((h) => h === "name" || h === "agent" || h === "agent name");
  const iEmail = col((h) => h.includes("email"));
  const iCell = col((h) => h.includes("cell") || h.includes("phone") && !h.includes("fub"));
  const iConsent = col((h) => h.startsWith("consent") && !h.includes("date"));
  const iDate = col((h) => h.includes("consent") && h.includes("date"));
  const iBy = col((h) => h.includes("collected"));
  if (iEmail < 0 || iCell < 0 || iConsent < 0) throw new Error("sheet needs Email, Personal Cell and Consent columns");
  const agents = await getAgents(env);
  const byEmail = /* @__PURE__ */ new Map();
  const byName = /* @__PURE__ */ new Map();
  for (const a of agents.values()) {
    if (a.email) byEmail.set(String(a.email).trim().toLowerCase(), a);
    byName.set(`${a.first_name} ${a.last_name}`.trim().toLowerCase(), a);
  }
  const book = {};
  const unmatched = [];
  const badCells = [];
  for (const row of values.slice(1)) {
    const get = /* @__PURE__ */ __name((i) => i >= 0 && row[i] !== void 0 ? String(row[i]).trim() : "", "get");
    const name = get(iName);
    const email = get(iEmail).toLowerCase();
    if (!name && !email) continue;
    const agent = byEmail.get(email) || byName.get(name.toLowerCase());
    if (!agent) {
      unmatched.push(name || email);
      continue;
    }
    const cell = normalizePhone(get(iCell));
    if (get(iCell) && !cell) badCells.push(name || email);
    book[String(agent.agent_id)] = {
      name: name || `${agent.first_name} ${agent.last_name}`,
      cell: cell || "",
      consent: /^(y|yes|true|x|✓|✔)$/i.test(get(iConsent)),
      consent_date: get(iDate),
      collected_by: get(iBy)
    };
  }
  for (const pair of String(env.AGENT_ALIASES || "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const [alias, target] = pair.split(":").map((s) => s.trim());
    if (book[target] && !book[alias]) book[alias] = book[target];
  }
  if (Object.keys(book).length === 0) throw new Error("no sheet rows matched a SISU agent; phone book left unchanged");
  await env.STATE.put("config:agent_phones", JSON.stringify(book));
  const ignore = /referral|recruiting/i;
  const missing = [...agents.values()].filter((a) => !book[String(a.agent_id)] && !ignore.test(`${a.first_name} ${a.last_name} ${a.email || ""}`)).map((a) => `${a.first_name} ${a.last_name}`);
  const entries = Object.values(book);
  const report = {
    at: (/* @__PURE__ */ new Date()).toISOString(),
    sheet_rows: values.length - 1,
    matched: entries.length,
    consented: entries.filter((e) => e.cell && e.consent).length,
    needs_consent: entries.filter((e) => e.cell && !e.consent).map((e) => e.name),
    no_cell: entries.filter((e) => !e.cell).map((e) => e.name),
    bad_cell_numbers: badCells,
    sheet_rows_not_in_sisu: unmatched,
    sisu_agents_not_on_sheet: missing
  };
  await env.STATE.put("report:roster_sync", JSON.stringify(report));
  return { matched: report.matched, consented: report.consented, sisu_agents_not_on_sheet: missing.length };
}
__name(syncRoster, "syncRoster");
async function googleAccessToken(env) {
  const sa = JSON.parse(env.GOOGLE_SA_JSON);
  const now = Math.floor(Date.now() / 1e3);
  const b64url = /* @__PURE__ */ __name((bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "b64url");
  const header = b64url(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(enc.encode(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  })));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(`${header}.${claims}`)));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${b64url(sig)}` })
  });
  if (!res.ok) throw new Error(`Google token HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).access_token;
}
__name(googleAccessToken, "googleAccessToken");
async function getAgents(env) {
  const agents = (await sisu(env, `/v1/team/get-team-agents?team_id=${env.SISU_TEAM_ID}`)).agents || [];
  return new Map(agents.map((a) => [String(a.agent_id), a]));
}
__name(getAgents, "getAgents");
async function updateSisuClient(env, clientId, updates) {
  try {
    const current = await getSisuClient(env, clientId);
    const write = {};
    const skipped = {};
    for (const [field, value] of Object.entries(updates)) {
      if (current[field]) skipped[field] = current[field];
      else write[field] = value;
    }
    if (Object.keys(write).length === 0) return { written: {}, skipped, has_signed: Boolean(current.signed_dt) };
    await sisu(env, `/v1/client/edit-client/${encodeURIComponent(clientId)}`, {
      method: "PUT",
      body: JSON.stringify({ first_name: current.first_name, last_name: current.last_name, type_id: current.type_id, ...write })
    });
    const after = await getSisuClient(env, clientId);
    return { written: write, skipped, verified: Object.keys(write).every((f) => Boolean(after[f])), has_signed: Boolean(after.signed_dt) };
  } catch (err) {
    console.error("sisu update failed", String(err));
    return { error: String(err) };
  }
}
__name(updateSisuClient, "updateSisuClient");
async function adminStart(request, env) {
  const body = await request.json();
  if (!body.client_id) return json({ error: "client_id required" }, 400);
  const client = await getSisuClient(env, body.client_id);
  const clientName = `${client.first_name || ""} ${client.last_name || ""}`.trim();
  let phone = body.to_test_phone === true ? normalizePhone(env.TEST_PHONE) : normalizePhone(body.agent_phone);
  let agentFirst = body.agent_first_name || "";
  if (!phone || !agentFirst) {
    const agent = (await getAgents(env)).get(String(client.agent_id));
    if (!phone) phone = normalizePhone(agent && agent.mobile_phone);
    if (!agentFirst) agentFirst = agent && agent.first_name || "";
  }
  if (!phone) return json({ error: "no agent phone found; pass agent_phone" }, 400);
  const apptDate = body.appt_date || todayInfo(env).date;
  const record = {
    client_id: String(body.client_id),
    client_name: clientName,
    agent_id: String(client.agent_id),
    agent_first_name: agentFirst,
    appt_set: client.appt_set_dt ? isoDate(client.appt_set_dt) : "",
    appt_type: body.appt_type || "",
    lead_source: client.lead_type || "",
    client_type: client.type_id || "",
    appt_date: apptDate,
    appt_label: apptDate !== "unknown" ? `on ${shortDate(apptDate)}` : client.appt_set_dt ? `(set ${shortDate(isoDate(client.appt_set_dt))})` : "",
    send_after: (/* @__PURE__ */ new Date()).toISOString(),
    sent_count: 0,
    last_sent_at: null,
    last_reply: null,
    created: (/* @__PURE__ */ new Date()).toISOString(),
    source: "admin"
  };
  let sent = false;
  let sendError = null;
  const pending = (await getPending(env, phone)).filter((p) => p.client_id !== record.client_id);
  if (body.queue === true) {
    record.active = false;
  } else {
    const msg = checkinMessage(1, record, pending.length + 1, todayInfo(env).date);
    if (body.send === true) {
      try {
        await sendSms(env, phone, await withOptOutNotice(env, phone, msg));
        sent = true;
      } catch (err) {
        sendError = String(err);
      }
    }
    record.history = [{ w: "us", t: msg }];
    record.followups = 0;
    for (const p of pending) p.active = false;
    record.active = true;
    record.sent_count = 1;
    record.last_sent_at = (/* @__PURE__ */ new Date()).toISOString();
    record.send_after = eveningOf(env, addDays(todayInfo(env).date, 1)).toISOString();
  }
  pending.push(record);
  await putPending(env, phone, pending);
  await writeLog(env, { action: "start", client_id: record.client_id, phone_last4: phone.slice(-4), sent, sendError });
  return json({ ok: true, client_name: clientName, appt_date: apptDate, phone_last4: phone.slice(-4), pending_for_agent: pending.length, sent, send_error: sendError });
}
__name(adminStart, "adminStart");
async function adminSimulate(request, env) {
  const body = await request.json();
  const phone = normalizePhone(body.phone);
  if (!phone || !body.text) return json({ error: "phone and text required" }, 400);
  return json(await handleReply(env, phone, String(body.text), { dryRun: body.dry_run !== false }));
}
__name(adminSimulate, "adminSimulate");
async function adminClear(request, env) {
  const body = await request.json();
  const phone = body.to_test_phone === true ? normalizePhone(env.TEST_PHONE) : normalizePhone(body.phone);
  if (!phone) return json({ error: "phone required" }, 400);
  await putPending(env, phone, []);
  return json({ ok: true });
}
__name(adminClear, "adminClear");
async function adminRunSchedule(request, env) {
  const body = await request.json().catch(() => ({}));
  return json(await runSchedule(env, { forceScan: body.force_scan === true, ignoreHours: body.ignore_hours === true }));
}
__name(adminRunSchedule, "adminRunSchedule");
async function adminPending(env) {
  const out = [];
  for (const phone of await listPendingPhones(env)) {
    const items = await getPending(env, phone);
    out.push({ phone_last4: phone.slice(-4), items: items.map((i) => ({ client_id: i.client_id, client_name: i.client_name, stage: i.stage || "outcome", active: Boolean(i.active), appt_label: i.appt_label, sent_count: i.sent_count, send_after: i.send_after, send_error: i.send_error })) });
  }
  return json(out);
}
__name(adminPending, "adminPending");
async function adminLog(env) {
  const list = await env.STATE.list({ prefix: "log:", limit: 25 });
  const out = [];
  for (const k of list.keys) out.push(JSON.parse(await env.STATE.get(k.name) || "{}"));
  return json(out);
}
__name(adminLog, "adminLog");
async function adminPutPhones(request, env) {
  const body = await request.json();
  const clean = {};
  for (const [id, e] of Object.entries(body || {})) {
    const cell = normalizePhone(e.cell);
    clean[String(id)] = { name: String(e.name || ""), cell: cell || "", consent: e.consent === true, consent_date: String(e.consent_date || "") };
  }
  await env.STATE.put("config:agent_phones", JSON.stringify(clean));
  await writeLog(env, { action: "phone_book_uploaded", agents: Object.keys(clean).length });
  return adminPhonesSummary(env);
}
__name(adminPutPhones, "adminPutPhones");
async function adminPhonesSummary(env) {
  const book = await getPhoneBook(env);
  const entries = Object.values(book);
  return json({
    agents: entries.length,
    with_cell: entries.filter((e) => e.cell).length,
    consented: entries.filter((e) => e.cell && e.consent).length,
    awaiting_consent: entries.filter((e) => e.cell && !e.consent).map((e) => e.name)
  });
}
__name(adminPhonesSummary, "adminPhonesSummary");
async function adminFlags(env) {
  const list = await env.STATE.list({ prefix: "flag:" });
  const out = [];
  for (const k of list.keys) out.push(JSON.parse(await env.STATE.get(k.name) || "{}"));
  return json(out);
}
__name(adminFlags, "adminFlags");
async function adminScanReport(env) {
  return json(JSON.parse(await env.STATE.get("report:last_scan") || "{}"));
}
__name(adminScanReport, "adminScanReport");
async function health(request, env, url) {
  if (url.searchParams.get("deep") !== "1") return json({ ok: true });
  if (!await adminOk(request, env)) return json({ error: "unauthorized" }, 401);
  const checks = {};
  try {
    checks.sisu = (await sisu(env, "/v1/ping-test")).status;
  } catch (e) {
    checks.sisu = String(e);
  }
  try {
    const r = await fetch("https://api.x.ai/v1/api-key", { headers: { Authorization: `Bearer ${env.XAI_API_KEY}` } });
    checks.xai = r.ok ? "OK" : `HTTP ${r.status}`;
  } catch (e) {
    checks.xai = String(e);
  }
  checks.twilio_auth_token_set = Boolean(env.TWILIO_AUTH_TOKEN);
  checks.twilio_send_ready = Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_MESSAGING_SERVICE_SID);
  checks.watcher_mode = env.WATCHER_MODE;
  checks.test_mode = isTestMode(env);
  checks.test_phone_set = Boolean(env.TEST_PHONE);
  checks.allowed_client_ids = env.ALLOWED_CLIENT_IDS;
  return json(checks);
}
__name(health, "health");
async function sendSms(env, to, body) {
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_MESSAGING_SERVICE_SID) {
    throw new Error("Twilio sending is not configured yet");
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({ To: to, MessagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID, Body: body })
  });
  if (!res.ok) throw new Error(`Twilio HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
__name(sendSms, "sendSms");
async function validTwilioSignature(authToken, url, params, signature) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const key = await crypto.subtle.importKey("raw", enc.encode(authToken), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  let bin = "";
  for (const b of mac) bin += String.fromCharCode(b);
  return safeEqual(btoa(bin), signature);
}
__name(validTwilioSignature, "validTwilioSignature");
var pendingTableReady = false;
async function pendingTable(env) {
  if (pendingTableReady) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS pending (phone TEXT PRIMARY KEY, items TEXT NOT NULL, updated TEXT)").run();
  pendingTableReady = true;
}
__name(pendingTable, "pendingTable");
async function getPending(env, phone) {
  await pendingTable(env);
  const row = await env.DB.prepare("SELECT items FROM pending WHERE phone = ?").bind(phone).first();
  return row ? JSON.parse(row.items) : [];
}
__name(getPending, "getPending");
async function listPendingPhones(env) {
  await pendingTable(env);
  const { results } = await env.DB.prepare("SELECT phone FROM pending ORDER BY phone").all();
  return results.map((r) => r.phone);
}
__name(listPendingPhones, "listPendingPhones");
async function putPending(env, phone, items) {
  await pendingTable(env);
  if (items.length === 0) await env.DB.prepare("DELETE FROM pending WHERE phone = ?").bind(phone).run();
  else await env.DB.prepare("INSERT INTO pending (phone, items, updated) VALUES (?, ?, ?) ON CONFLICT(phone) DO UPDATE SET items = excluded.items, updated = excluded.updated").bind(phone, JSON.stringify(items), (/* @__PURE__ */ new Date()).toISOString()).run();
}
__name(putPending, "putPending");
async function writeLog(env, entry) {
  const key = `log:${String(9999999999999 - Date.now()).padStart(13, "0")}:${crypto.randomUUID().slice(0, 8)}`;
  await env.STATE.put(key, JSON.stringify({ at: (/* @__PURE__ */ new Date()).toISOString(), ...entry }), { expirationTtl: LOG_TTL_SECONDS });
}
__name(writeLog, "writeLog");
async function adminOk(request, env) {
  const header = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || !header.startsWith("Bearer ")) return false;
  return safeEqual(header.slice(7), env.ADMIN_TOKEN);
}
__name(adminOk, "adminOk");
function safeEqual(a, b) {
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  if (x.byteLength !== y.byteLength) return false;
  return crypto.subtle.timingSafeEqual(x, y);
}
__name(safeEqual, "safeEqual");
function normalizePhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}
__name(normalizePhone, "normalizePhone");
function localParts(env, date) {
  const tz = env.TZ_NAME || "America/Chicago";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date).map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute) };
}
__name(localParts, "localParts");
function zonedTime(env, isoDay, hour) {
  const [y, m, d] = isoDay.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour);
  const lp = localParts(env, new Date(guess));
  const [ly, lm, ld] = lp.date.split("-").map(Number);
  const offsetMs = Date.UTC(ly, lm - 1, ld, lp.hour, lp.minute) - guess;
  return new Date(guess - offsetMs);
}
__name(zonedTime, "zonedTime");
function todayInfo(env) {
  const tz = env.TZ_NAME || "America/Chicago";
  const now = /* @__PURE__ */ new Date();
  return {
    date: localParts(env, now).date,
    weekday: new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(now)
  };
}
__name(todayInfo, "todayInfo");
function addDays(isoDay, n) {
  const [y, m, d] = isoDay.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
__name(addDays, "addDays");
function daysBetween(fromIso, toIso) {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / (24 * HOUR_MS));
}
__name(daysBetween, "daysBetween");
function isoDate(sisuDate) {
  const t = Date.parse(sisuDate);
  return Number.isNaN(t) ? String(sisuDate) : new Date(t).toISOString().slice(0, 10);
}
__name(isoDate, "isoDate");
function shortDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${Number(m[2])}/${Number(m[3])}` : String(iso || "");
}
__name(shortDate, "shortDate");
function twiml(message) {
  const inner = message ? `<Message>${escapeXml(message)}</Message>` : "";
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, {
    headers: { "Content-Type": "text/xml; charset=utf-8" }
  });
}
__name(twiml, "twiml");
function escapeXml(s) {
  return String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]);
}
__name(escapeXml, "escapeXml");
function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
}
__name(json, "json");
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
