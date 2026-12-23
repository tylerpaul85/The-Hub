export type WatcherMode = "off" | "dry" | "live";

export interface CheckinSettings {
  id: number;
  watcher_mode: WatcherMode;
  allowed_client_ids: string;
  sisu_team_id: number;
  sisu_admin_agent_id: number;
  agent_aliases: string;
  checkin_after_days: number;
  checkin_max_age_days: number;
  scan_start_hour: number;
  evening_hour: number;
  send_end_hour: number;
  max_sends_per_run: number;
  min_confidence: number;
  sign_followup_days: number;
  resched_followup_days: number;
  max_followups: number;
  claude_model: string;
  tz_name: string;
  last_scan_at: string | null;
  updated_at: string;
}

export interface RosterEntry {
  toolbox_agent_id: string;
  sisu_agent_id: string;
  name: string;
  email: string;
  cell: string;
  consent: boolean;
  consent_date: string;
  collected_by: string;
}

export type PhoneBook = Record<string, RosterEntry>;

export interface SisuAgent {
  agent_id: number | string;
  first_name?: string;
  last_name?: string;
  email?: string;
  mobile_phone?: string;
}

export interface SisuClient {
  client_id: number | string;
  first_name?: string;
  last_name?: string;
  email?: string;
  agent_id: number | string;
  appt_set_dt?: string | null;
  appt_dt?: string | null;
  signed_dt?: string | null;
  status?: string;
  lead_type?: string;
  type_id?: string;
}

export interface FubApptEntry {
  date: string;
  type: string;
  created: string;
}

export type FubApptIndex = Record<string, FubApptEntry[]>;

export interface FubApptMatch extends FubApptEntry {
  by: string;
}

export interface ConversationLine {
  w: "us" | "agent";
  t: string;
}

export type CheckinStage = "ask_signed" | "sign_followup" | "resched_followup" | null;

export interface CheckinPendingRow {
  id?: string;
  phone: string;
  client_id: string;
  client_name: string;
  agent_id: string;
  agent_first_name: string;
  appt_date: string;
  appt_label: string;
  appt_set: string;
  fub_match: string;
  appt_type: string;
  lead_source: string;
  client_type: string;
  stage: CheckinStage;
  met_date: string | null;
  known_met: boolean;
  active: boolean;
  followups: number;
  sent_count: number;
  send_after: string;
  last_sent_at: string | null;
  last_touch: string | null;
  history: ConversationLine[];
  send_error: string | null;
  source: "watcher" | "admin";
  paused?: boolean;
  closed_at?: string | null;
  close_reason?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type ReplyOutcome =
  | "met"
  | "not_met"
  | "no_show"
  | "rescheduled"
  | "cancelled"
  | "skip"
  | "question"
  | "not_mine"
  | "unclear";

export interface ParsedReply {
  outcome: ReplyOutcome;
  appt_met_date: string | null;
  signed: boolean | null;
  signed_date: string | null;
  agreement_type: "buyer_agreement" | "listing_agreement" | null;
  reschedule_date: string | null;
  next_step: string | null;
  next_step_date: string | null;
  other_client_mentioned: string | null;
  answer: string | null;
  confidence: number;
  clarifying_question: string | null;
}

export interface ScanCandidateRow {
  client_id: string;
  client_name: string;
  agent: string;
  agent_id: string;
  appt_set: string;
  days_since_set: number;
  fub_appt_date: string | null;
  fub_appt_type: string | null;
  fub_match: string;
  first_text_on: string;
  status: string;
  roster: "not on roster" | "no cell" | "consented" | "needs consent";
}

export interface ScanReport {
  at: string;
  mode: WatcherMode;
  test_mode: boolean;
  window: { appt_set_from: string; appt_set_to: string };
  sisu_rows: number;
  open_count: number;
  created: number;
  closed: number;
  fub_enabled: boolean;
  candidates: ScanCandidateRow[];
}

export interface RosterSyncReport {
  at: string;
  hub_agents: number;
  matched: number;
  consented: number;
  needs_consent: string[];
  no_cell: string[];
  bad_cell_numbers: string[];
  hub_agents_not_in_sisu: string[];
  sisu_agents_not_in_hub: string[];
}
