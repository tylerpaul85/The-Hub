import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type {
  CheckinSettings,
  PhoneBook,
  RosterSyncReport,
  SisuAgent,
} from "./types.ts";
import { normalizePhone } from "./dates.ts";

interface ToolboxAgentRow {
  id: string;
  name: string;
  email: string | null;
  active: boolean;
}

interface RosterRow {
  toolbox_agent_id: string;
  personal_cell: string | null;
  sms_consent: boolean;
  consent_date: string | null;
  consent_collected_by: string | null;
  sisu_agent_id: string | null;
  sisu_agent_name: string | null;
}

/**
 * Builds the active phoneBook from the Hub's public.toolbox_agents +
 * public.checkin_agent_roster, matching SISU agents by @mattsmithrealestategroup.com email
 * (no Google Sheet or Google service account).
 * Also writes the roster_sync report to public.checkin_reports and caches sisu_agent_id.
 */
export async function syncRosterFromHub(
  supabase: SupabaseClient,
  settings: CheckinSettings,
  sisuAgents: Map<string, SisuAgent>,
): Promise<{ phoneBook: PhoneBook; report: RosterSyncReport }> {
  const [{ data: hubAgents, error: aErr }, { data: rosterRows, error: rErr }] =
    await Promise.all([
      supabase
        .from("toolbox_agents")
        .select("id, name, email, active")
        .order("name", { ascending: true }),
      supabase
        .from("checkin_agent_roster")
        .select(
          "toolbox_agent_id, personal_cell, sms_consent, consent_date, consent_collected_by, sisu_agent_id, sisu_agent_name",
        ),
    ]);

  if (aErr) throw new Error(`Failed to read toolbox_agents: ${aErr.message}`);
  if (rErr) throw new Error(`Failed to read checkin_agent_roster: ${rErr.message}`);

  const rosterByToolboxId = new Map<string, RosterRow>();
  for (const r of (rosterRows || []) as RosterRow[]) {
    rosterByToolboxId.set(r.toolbox_agent_id, r);
  }

  // Index SISU agents strictly by @mattsmithrealestategroup.com email (case-insensitive)
  const sisuByEmail = new Map<string, SisuAgent>();
  for (const a of sisuAgents.values()) {
    const em = String(a.email || "").trim().toLowerCase();
    if (em && em.endsWith("@mattsmithrealestategroup.com")) {
      sisuByEmail.set(em, a);
    }
  }

  const phoneBook: PhoneBook = {};
  const hubNotInSisu: string[] = [];
  const badCells: string[] = [];
  const sisuIdUpdates: Array<{
    toolbox_agent_id: string;
    sisu_agent_id: string;
    sisu_agent_name: string;
  }> = [];

  const activeHubAgents = ((hubAgents || []) as ToolboxAgentRow[]).filter((a) => a.active);

  for (const hubAgent of activeHubAgents) {
    const email = String(hubAgent.email || "").trim().toLowerCase();
    const roster = rosterByToolboxId.get(hubAgent.id);

    if (!email || !email.endsWith("@mattsmithrealestategroup.com")) {
      if (roster) {
        hubNotInSisu.push(`${hubAgent.name} (missing @mattsmithrealestategroup.com email)`);
      }
      continue;
    }

    const sisuAgent = sisuByEmail.get(email);
    if (!sisuAgent) {
      hubNotInSisu.push(`${hubAgent.name} (${email})`);
      continue;
    }

    const sisuId = String(sisuAgent.agent_id);
    const sisuFullName = `${sisuAgent.first_name || ""} ${sisuAgent.last_name || ""}`.trim();

    if (!roster || roster.sisu_agent_id !== sisuId || roster.sisu_agent_name !== sisuFullName) {
      sisuIdUpdates.push({
        toolbox_agent_id: hubAgent.id,
        sisu_agent_id: sisuId,
        sisu_agent_name: sisuFullName,
      });
    }

    const rawCell = roster?.personal_cell || "";
    const cell = normalizePhone(rawCell);
    if (rawCell && !cell) {
      badCells.push(hubAgent.name);
    }

    phoneBook[sisuId] = {
      toolbox_agent_id: hubAgent.id,
      sisu_agent_id: sisuId,
      name: hubAgent.name || sisuFullName,
      email,
      cell: cell || "",
      consent: Boolean(roster?.sms_consent),
      consent_date: roster?.consent_date || "",
      collected_by: roster?.consent_collected_by || "",
    };
  }

  // Apply AGENT_ALIASES (e.g. "265708:268140" for Heidi Allen = Haidemarie Allen)
  for (const pair of String(settings.agent_aliases || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const [alias, target] = pair.split(":").map((s) => s.trim());
    if (alias && target && phoneBook[target] && !phoneBook[alias]) {
      phoneBook[alias] = { ...phoneBook[target], sisu_agent_id: alias };
    }
  }

  // Upsert cached sisu_agent_id / sisu_agent_name for all matched hub agents
  // (only sets those 2 fields on conflict — never touches personal_cell or consent)
  if (sisuIdUpdates.length > 0) {
    const { error: upErr } = await supabase
      .from("checkin_agent_roster")
      .upsert(sisuIdUpdates, { onConflict: "toolbox_agent_id" });
    if (upErr) {
      console.error("Failed to upsert sisu_agent_id cache", upErr.message);
    }
  }

  // Ignore referral / recruiting SISU accounts (same filter as original worker)
  const ignore = /referral|recruiting/i;
  const sisuNotInHub = [...sisuAgents.values()]
    .filter(
      (a) =>
        !phoneBook[String(a.agent_id)] &&
        !ignore.test(`${a.first_name || ""} ${a.last_name || ""} ${a.email || ""}`),
    )
    .map((a) => `${a.first_name || ""} ${a.last_name || ""}`.trim() || `agent ${a.agent_id}`);

  // Deduplicate entries by toolbox_agent_id so aliases aren't double-counted in report metrics
  const uniqueEntries = Array.from(
    new Map(Object.values(phoneBook).map((e) => [e.toolbox_agent_id, e])).values(),
  );

  const report: RosterSyncReport = {
    at: new Date().toISOString(),
    hub_agents: activeHubAgents.length,
    matched: uniqueEntries.length,
    consented: uniqueEntries.filter((e) => e.cell && e.consent).length,
    needs_consent: uniqueEntries.filter((e) => e.cell && !e.consent).map((e) => e.name),
    no_cell: uniqueEntries.filter((e) => !e.cell).map((e) => e.name),
    bad_cell_numbers: badCells,
    hub_agents_not_in_sisu: hubNotInSisu,
    sisu_agents_not_in_hub: sisuNotInHub,
  };

  await supabase.from("checkin_reports").upsert(
    {
      report_key: "roster_sync",
      data: report,
    },
    { onConflict: "report_key" },
  );

  return { phoneBook, report };
}
