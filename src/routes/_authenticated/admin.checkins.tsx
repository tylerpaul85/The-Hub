/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute, Navigate } from "@tanstack/react-router";
import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Activity,
  AlertTriangle,
  Bot,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Edit2,
  FileSpreadsheet,
  Flag,
  FlaskConical,
  HeartPulse,
  MessageSquare,
  OctagonAlert,
  Pause,
  Phone,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Trash2,
  Upload,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { format, isToday } from "date-fns";
import {
  formatPhoneDisplay,
  normalizeUsPhone,
  parseRosterImport,
  type RosterRowLite,
  type ToolboxAgentLite,
} from "@/lib/checkins-csv";

export const Route = createFileRoute("/_authenticated/admin/checkins")({
  component: AdminCheckinsPage,
  head: () => ({ meta: [{ title: "Appt Check-ins — MSREG Hub" }] }),
});

interface CheckinSettingsRow {
  id: number;
  watcher_mode: "off" | "dry" | "live";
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

interface ExtendedRosterRow extends RosterRowLite {
  notes?: string | null;
  consent_method?: string | null;
  opted_out_twilio?: boolean;
  opted_out_at?: string | null;
}

interface PendingCheckinRow {
  id: string;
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
  stage: string | null;
  met_date: string | null;
  known_met: boolean;
  active: boolean;
  paused: boolean;
  followups: number;
  sent_count: number;
  send_after: string;
  last_sent_at: string | null;
  last_touch: string | null;
  history: Array<{ w: "us" | "agent"; t: string }>;
  send_error: string | null;
  source: string;
  closed_at: string | null;
  close_reason: string | null;
  created_at: string;
}

interface CheckinMessageRow {
  id: string;
  checkin_id: string | null;
  client_id: string | null;
  phone_last4: string | null;
  direction: "outbound" | "inbound";
  body: string;
  stage: string | null;
  twilio_sid: string | null;
  parsed_json: any;
  sisu_result: any;
  dry_run: boolean;
  error: string | null;
  created_at: string;
}

interface ScanCandidate {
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

interface ScanReport {
  at: string;
  mode: string;
  test_mode?: boolean;
  window: { appt_set_from: string; appt_set_to: string };
  sisu_rows: number;
  open_count: number;
  created: number;
  closed: number;
  fub_enabled?: boolean;
  candidates: ScanCandidate[];
}

interface RosterSyncReport {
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

interface HealthResponse {
  checked_at: string;
  sisu?: { ok: boolean; status: string; detail?: string };
  anthropic?: {
    ok: boolean;
    status: string;
    detail?: string;
    configured_model?: string;
    model_found_in_list?: boolean;
  };
  fub?: { ok: boolean; status: string; detail?: string };
  twilio?: {
    ok: boolean;
    account_status: string;
    account_sid_set: boolean;
    auth_token_set: boolean;
    messaging_service_sid_set: boolean;
    send_ready: boolean;
    test_phone_set: boolean;
  };
  settings?: Record<string, unknown> | null;
}

interface TestSuiteResponse {
  ok: boolean;
  model: string;
  passed: number;
  total: number;
  all_passed: boolean;
  results: Array<{
    id: string;
    name: string;
    reply: string;
    passed: boolean;
    failures: string[];
    parsed?: any;
    error?: string;
    duration_ms: number;
  }>;
}

const VERBAL_CONSENT_SCRIPT = `"Matt Smith Real Estate Group sends appointment check-in texts to our agents, up to 1 msg per day per appointment until you reply with the outcome. Msg & data rates may apply. Reply HELP for help, STOP to opt out. Terms & Privacy: https://msreginternal.com/privacy-policy. Do you agree to receive these texts at [mobile]?"`;

const TWILIO_ERROR_HINTS: Record<string, string> = {
  "21610": "Agent texted STOP (blocked by Twilio until they reply START)",
  "30034": "A2P 10DLC campaign not approved yet",
  "30007": "Carrier filtered message",
};

function decodeTwilioHint(err: string | null | undefined): string | null {
  if (!err) return null;
  for (const [code, hint] of Object.entries(TWILIO_ERROR_HINTS)) {
    if (err.includes(code)) return `${code}: ${hint}`;
  }
  return null;
}

const sb = supabase as any;

async function invokeCheckinFunction<T>(
  functionName: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error("You must be signed in as an admin.");

  const baseUrl = import.meta.env.VITE_SUPABASE_URL;
  const anonKey =
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;

  const res = await fetch(`${baseUrl}/functions/v1/${functionName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(anonKey ? { apikey: anonKey } : {}),
    },
    body: JSON.stringify(body ?? {}),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Edge Function ${functionName} failed (HTTP ${res.status})`);
  }
  return data as T;
}

function AdminCheckinsPage() {
  const { isAdmin, loading, user } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState("overview");
  const [healthResult, setHealthResult] = useState<HealthResponse | null>(null);

  // Filters
  const [checkinSearch, setCheckinSearch] = useState("");
  const [checkinStageFilter, setCheckinStageFilter] = useState("all");
  const [checkinShowClosed, setCheckinShowClosed] = useState(false);
  const [scanSearch, setScanSearch] = useState("");
  const [scanStatusFilter, setScanStatusFilter] = useState("all");
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterFilter, setRosterFilter] = useState("all");
  const [logSearch, setLogSearch] = useState("");
  const [logActionFilter, setLogActionFilter] = useState("all");

  // Conversation Drawer / Dialog
  const [viewingCheckin, setViewingCheckin] = useState<PendingCheckinRow | null>(null);

  // Close Check-in Modal
  const [closingCheckin, setClosingCheckin] = useState<PendingCheckinRow | null>(null);
  const [closeReasonInput, setCloseReasonInput] = useState("admin_closed");

  // Reschedule Next Send Modal
  const [reschedCheckin, setReschedCheckin] = useState<PendingCheckinRow | null>(null);
  const [nextSendInput, setNextSendInput] = useState("");

  // Edit single roster row modal
  const [editingAgent, setEditingAgent] = useState<{
    agent: ToolboxAgentLite;
    roster: ExtendedRosterRow | null;
  } | null>(null);
  const [editCell, setEditCell] = useState("");
  const [editConsent, setEditConsent] = useState(false);
  const [editConsentDate, setEditConsentDate] = useState("");
  const [editCollectedBy, setEditCollectedBy] = useState("");
  const [editNotes, setEditNotes] = useState("");

  // Quick-add missing SISU agent modal
  const [addingMissingName, setAddingMissingName] = useState<string | null>(null);
  const [missingEmail, setMissingEmail] = useState("");
  const [missingCell, setMissingCell] = useState("");
  const [missingConsent, setMissingConsent] = useState(false);
  const [missingCollectedBy, setMissingCollectedBy] = useState("");

  // CSV / Paste Importer modal
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [allowOverwriteExisting, setAllowOverwriteExisting] = useState(false);
  const [selectedConflictIds, setSelectedConflictIds] = useState<Set<string>>(new Set());

  // Test Console state
  const [simMode, setSimMode] = useState<"synthetic" | "test_phone">("synthetic");
  const [simClientName, setSimClientName] = useState("David Harker");
  const [simClientType, setSimClientType] = useState<"b" | "s">("b");
  const [simApptDate, setSimApptDate] = useState("unknown");
  const [simApptSet, setSimApptSet] = useState(() => new Date().toISOString().slice(0, 10));
  const [simStage, setSimStage] = useState<string>("outcome");
  const [simReplyText, setSimReplyText] = useState("Met Monday signed bba and showing houses today");
  const [simDryRun, setSimDryRun] = useState(true);
  const [simResult, setSimResult] = useState<any>(null);

  const [startClientId, setStartClientId] = useState("6873942");
  const [startApptDate, setStartApptDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startSendSms, setStartSendSms] = useState(false);
  const [startQueueOnly, setStartQueueOnly] = useState(false);

  // Hand-picked single appointment send modal (from Scan Report)
  const [pickingCandidate, setPickingCandidate] = useState<ScanCandidate | null>(null);
  const [pickSendToAgent, setPickSendToAgent] = useState(true);
  const [pickAllowSisuWrite, setPickAllowSisuWrite] = useState(true);

  const [testSuiteResult, setTestSuiteResult] = useState<TestSuiteResponse | null>(null);
  const [customTestsJson, setCustomTestsJson] = useState<any[] | null>(null);

  // Settings local draft
  const [settingsDraft, setSettingsDraft] = useState<CheckinSettingsRow | null>(null);

  // ==================== QUERIES ====================
  const { data: settings } = useQuery<CheckinSettingsRow | null>({
    queryKey: ["checkin-settings"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await sb
        .from("checkin_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      if (data && !settingsDraft) setSettingsDraft(data as CheckinSettingsRow);
      return data as CheckinSettingsRow | null;
    },
  });

  const { data: hubAgents = [] } = useQuery<ToolboxAgentLite[]>({
    queryKey: ["checkin-toolbox-agents"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await sb
        .from("toolbox_agents")
        .select("id, name, email, active")
        .order("name", { ascending: true });
      if (error) throw error;
      return (data || []) as ToolboxAgentLite[];
    },
  });

  const { data: rosterRows = [] } = useQuery<ExtendedRosterRow[]>({
    queryKey: ["checkin-agent-roster"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await sb
        .from("checkin_agent_roster")
        .select(
          "id, toolbox_agent_id, personal_cell, sms_consent, consent_date, consent_collected_by, sisu_agent_id, sisu_agent_name, notes, consent_method, opted_out_twilio, opted_out_at",
        );
      if (error) throw error;
      return (data || []) as ExtendedRosterRow[];
    },
  });

  const { data: allCheckins = [] } = useQuery<PendingCheckinRow[]>({
    queryKey: ["checkin-pending-all", checkinShowClosed],
    enabled: isAdmin,
    queryFn: async () => {
      let q = sb
        .from("checkin_pending")
        .select("*")
        .order("active", { ascending: false })
        .order("send_after", { ascending: true })
        .limit(200);
      if (!checkinShowClosed) {
        q = q.is("closed_at", null);
      }
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as PendingCheckinRow[];
    },
  });

  const { data: conversationMessages = [] } = useQuery<CheckinMessageRow[]>({
    queryKey: ["checkin-messages", viewingCheckin?.id, viewingCheckin?.client_id],
    enabled: isAdmin && Boolean(viewingCheckin),
    queryFn: async () => {
      if (!viewingCheckin) return [];
      const { data, error } = await sb
        .from("checkin_messages")
        .select("*")
        .eq("client_id", viewingCheckin.client_id)
        .order("created_at", { ascending: true })
        .limit(100);
      if (error) throw error;
      return (data || []) as CheckinMessageRow[];
    },
  });

  const { data: reports = {} } = useQuery<Record<string, any>>({
    queryKey: ["checkin-reports"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await sb
        .from("checkin_reports")
        .select("report_key, data, updated_at");
      if (error) throw error;
      const map: Record<string, any> = {};
      for (const r of data || []) map[r.report_key] = r.data;
      return map;
    },
  });

  const { data: logs = [] } = useQuery<any[]>({
    queryKey: ["checkin-logs"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await sb
        .from("checkin_log")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(150);
      if (error) throw error;
      return data || [];
    },
  });

  const { data: flags = [] } = useQuery<any[]>({
    queryKey: ["checkin-flags"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await sb
        .from("checkin_flags")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const { data: settingsAudit = [] } = useQuery<any[]>({
    queryKey: ["checkin-settings-audit"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await sb
        .from("checkin_settings_audit")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(25);
      if (error) throw error;
      return data || [];
    },
  });

  const rosterByAgentId = useMemo(() => {
    const m = new Map<string, ExtendedRosterRow>();
    for (const r of rosterRows) m.set(r.toolbox_agent_id, r);
    return m;
  }, [rosterRows]);

  const lastScan: ScanReport | null = reports.last_scan || null;
  const rosterSyncReport: RosterSyncReport | null = reports.roster_sync || null;

  // Overview KPIs
  const overviewStats = useMemo(() => {
    const openCheckins = allCheckins.filter((c) => !c.closed_at).length;
    const openFlags = flags.filter((f) => f.status === "open").length;
    let sentToday = 0;
    let repliesToday = 0;
    let sisuUpdatesToday = 0;

    for (const l of logs) {
      if (!l.created_at || !isToday(new Date(l.created_at))) continue;
      if (/^sent_\d+/.test(l.action)) sentToday++;
      if (
        [
          "updated",
          "updated_asking_signed",
          "updated_not_signed",
          "updated_sent_out",
          "signed_updated",
          "clarify",
          "rescheduled",
          "no_show",
          "cancelled",
          "skipped",
          "flagged_not_mine",
          "not_signed",
          "lost",
        ].includes(l.action)
      ) {
        repliesToday++;
      }
      if (
        ["updated", "updated_asking_signed", "updated_not_signed", "updated_sent_out", "signed_updated"].includes(
          l.action,
        )
      ) {
        sisuUpdatesToday++;
      }
    }

    return { openCheckins, openFlags, sentToday, repliesToday, sisuUpdatesToday };
  }, [allCheckins, flags, logs]);

  // ==================== MUTATIONS ====================
  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["checkin-settings"] });
    queryClient.invalidateQueries({ queryKey: ["checkin-settings-audit"] });
    queryClient.invalidateQueries({ queryKey: ["checkin-pending-all"] });
    queryClient.invalidateQueries({ queryKey: ["checkin-reports"] });
    queryClient.invalidateQueries({ queryKey: ["checkin-agent-roster"] });
    queryClient.invalidateQueries({ queryKey: ["checkin-logs"] });
    queryClient.invalidateQueries({ queryKey: ["checkin-flags"] });
    queryClient.invalidateQueries({ queryKey: ["checkin-messages"] });
  };

  const healthMutation = useMutation({
    mutationFn: () => invokeCheckinFunction<HealthResponse>("checkin-health"),
    onSuccess: (data) => {
      setHealthResult(data);
      toast.success("Health check completed");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const emergencyStopMutation = useMutation({
    mutationFn: async () => {
      const { error } = await sb
        .from("checkin_settings")
        .update({ watcher_mode: "off", updated_by: user?.id ?? null })
        .eq("id", 1);
      if (error) throw error;
      await sb.from("checkin_log").insert({
        action: "emergency_stop",
        payload: { triggered_by: user?.email || user?.id },
      });
    },
    onSuccess: () => {
      setSettingsDraft((prev) => (prev ? { ...prev, watcher_mode: "off" } : prev));
      invalidateAll();
      toast.success("EMERGENCY STOP: Mode set to OFF. No automated scans or texts will run.");
    },
    onError: (err: any) => toast.error(err?.message || "Failed to stop"),
  });

  const dryScanMutation = useMutation({
    mutationFn: () =>
      invokeCheckinFunction<{ ok: boolean; scan: ScanReport; roster: any }>("checkin-scan-sisu", {
        dry_run: true,
        ignore_hours: true,
        force_scan: true,
      }),
    onSuccess: (res) => {
      invalidateAll();
      toast.success(
        `Dry-run scan complete: ${res.scan?.open_count ?? 0} open appointments across ${
          res.scan?.sisu_rows ?? 0
        } SISU clients`,
      );
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const syncRosterMutation = useMutation({
    mutationFn: () =>
      invokeCheckinFunction<{ ok: boolean; roster: RosterSyncReport }>("checkin-scan-sisu", {
        sync_roster_only: true,
      }),
    onSuccess: (res) => {
      invalidateAll();
      toast.success(
        `Roster synced with SISU: ${res.roster?.matched ?? 0} matched, ${
          res.roster?.consented ?? 0
        } consented`,
      );
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveRosterEntryMutation = useMutation({
    mutationFn: async (payload: {
      toolbox_agent_id: string;
      personal_cell: string | null;
      sms_consent: boolean;
      consent_date: string | null;
      consent_collected_by: string | null;
      notes: string | null;
      consent_method: string;
    }) => {
      const { error } = await sb
        .from("checkin_agent_roster")
        .upsert(payload, { onConflict: "toolbox_agent_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["checkin-agent-roster"] });
      setEditingAgent(null);
      toast.success("Agent texting roster updated");
    },
    onError: (err: any) => toast.error(err?.message || "Failed to save roster entry"),
  });

  const addMissingAgentMutation = useMutation({
    mutationFn: async () => {
      if (!addingMissingName) return;
      const email = missingEmail.trim().toLowerCase();
      if (!email.endsWith("@mattsmithrealestategroup.com")) {
        throw new Error("Email must be an @mattsmithrealestategroup.com address");
      }
      const normCell = missingCell.trim() ? normalizeUsPhone(missingCell) : null;
      if (missingCell.trim() && !normCell) {
        throw new Error("Enter a valid 10-digit US personal cell number");
      }
      const { data: createdAgent, error: aErr } = await sb
        .from("toolbox_agents")
        .insert({ name: addingMissingName.trim(), email, active: true })
        .select("id")
        .single();
      if (aErr) throw aErr;

      const { error: rErr } = await sb.from("checkin_agent_roster").insert({
        toolbox_agent_id: createdAgent.id,
        personal_cell: normCell,
        sms_consent: missingConsent,
        consent_date: missingConsent ? new Date().toISOString().slice(0, 10) : null,
        consent_collected_by: missingCollectedBy.trim() || null,
        consent_method: "verbal",
      });
      if (rErr) throw rErr;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["checkin-toolbox-agents"] });
      queryClient.invalidateQueries({ queryKey: ["checkin-agent-roster"] });
      setAddingMissingName(null);
      setMissingEmail("");
      setMissingCell("");
      setMissingConsent(false);
      setMissingCollectedBy("");
      toast.success("Agent added to Hub Toolbox & Texting Roster");
    },
    onError: (err: any) => toast.error(err?.message || "Failed to add agent"),
  });

  const togglePauseMutation = useMutation({
    mutationFn: async (row: PendingCheckinRow) => {
      const { error } = await sb
        .from("checkin_pending")
        .update({ paused: !row.paused })
        .eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidateAll();
      toast.success("Check-in pause state updated");
    },
    onError: (err: any) => toast.error(err?.message || "Failed to update pause state"),
  });

  const closeCheckinMutation = useMutation({
    mutationFn: async () => {
      if (!closingCheckin) return;
      const { error } = await sb
        .from("checkin_pending")
        .update({
          active: false,
          closed_at: new Date().toISOString(),
          close_reason: closeReasonInput.trim() || "admin_closed",
        })
        .eq("id", closingCheckin.id);
      if (error) throw error;
      await sb.from("checkin_log").insert({
        action: "admin_closed_checkin",
        client_id: closingCheckin.client_id,
        phone_last4: closingCheckin.phone.slice(-4),
        payload: { reason: closeReasonInput.trim() || "admin_closed", by: user?.email },
      });
    },
    onSuccess: () => {
      setClosingCheckin(null);
      invalidateAll();
      toast.success("Check-in closed");
    },
    onError: (err: any) => toast.error(err?.message || "Failed to close check-in"),
  });

  const rescheduleSendMutation = useMutation({
    mutationFn: async () => {
      if (!reschedCheckin || !nextSendInput) return;
      const iso = new Date(nextSendInput).toISOString();
      const { error } = await sb
        .from("checkin_pending")
        .update({ send_after: iso })
        .eq("id", reschedCheckin.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setReschedCheckin(null);
      invalidateAll();
      toast.success("Next send time updated");
    },
    onError: (err: any) => toast.error(err?.message || "Failed to update next send time"),
  });

  const resendNowMutation = useMutation({
    mutationFn: (checkinId: string) =>
      invokeCheckinFunction("checkin-admin", { action: "resend_now", checkin_id: checkinId }),
    onSuccess: () => {
      invalidateAll();
      toast.success("Check-in SMS resent");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const resolveFlagMutation = useMutation({
    mutationFn: async (flagId: string) => {
      const { error } = await sb
        .from("checkin_flags")
        .update({
          status: "resolved",
          resolved_at: new Date().toISOString(),
          resolved_by: user?.id ?? null,
        })
        .eq("id", flagId);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidateAll();
      toast.success("Flag marked resolved");
    },
    onError: (err: any) => toast.error(err?.message || "Failed to resolve flag"),
  });

  const simulateMutation = useMutation({
    mutationFn: () =>
      invokeCheckinFunction<{ ok: boolean; result: any }>("checkin-admin", {
        action: "simulate",
        to_test_phone: simMode === "test_phone",
        text: simReplyText,
        dry_run: simDryRun,
        ...(simMode === "synthetic"
          ? {
              synthetic: {
                client_id: "6873942",
                client_name: simClientName,
                client_type: simClientType,
                appt_date: simApptDate,
                appt_set: simApptSet,
                stage: simStage === "outcome" ? null : simStage,
              },
            }
          : {}),
      }),
    onSuccess: (res) => {
      setSimResult(res.result);
      invalidateAll();
      toast.success("Simulation complete");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const startTestMutation = useMutation({
    mutationFn: () =>
      invokeCheckinFunction("checkin-admin", {
        action: "start",
        client_id: startClientId.trim(),
        appt_date: startApptDate,
        to_test_phone: true,
        send: startSendSms,
        queue: startQueueOnly,
      }),
    onSuccess: (res: any) => {
      invalidateAll();
      if (res.send_error) {
        toast.error(`Check-in created, but Twilio failed: ${res.send_error}`);
      } else {
        toast.success(
          `Test check-in created for ${res.client_name} (phone ••••${res.phone_last4}${
            res.sent ? ", SMS sent!" : ""
          })`,
        );
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const sendCandidateMutation = useMutation({
    mutationFn: (c: ScanCandidate) =>
      invokeCheckinFunction("checkin-admin", {
        action: "start",
        client_id: c.client_id,
        appt_date: c.fub_appt_date || "unknown",
        appt_type: c.fub_appt_type || "",
        to_test_phone: !pickSendToAgent,
        send: true,
        queue: false,
        allow_sisu_write: pickAllowSisuWrite,
      }),
    onSuccess: (res: any) => {
      setPickingCandidate(null);
      invalidateAll();
      if (res.send_error) {
        toast.error(`Check-in created, but Twilio failed: ${res.send_error}`);
      } else {
        toast.success(
          `SMS sent for ${res.client_name} to ••••${res.phone_last4}! Track the thread in the Check-ins tab.`,
        );
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const runScheduleMutation = useMutation({
    mutationFn: (opts: { force_scan: boolean; ignore_hours: boolean }) =>
      invokeCheckinFunction("checkin-admin", { action: "run_schedule", ...opts }),
    onSuccess: (res: any) => {
      invalidateAll();
      toast.success(`Schedule finished (mode: ${res.mode})`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const clearTestPhoneMutation = useMutation({
    mutationFn: () =>
      invokeCheckinFunction<{ ok: boolean; closed: number }>("checkin-admin", {
        action: "clear_phone",
        to_test_phone: true,
      }),
    onSuccess: (res) => {
      invalidateAll();
      toast.success(`Cleared ${res.closed} open check-in(s) on TEST_PHONE`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const runTestsMutation = useMutation({
    mutationFn: () =>
      invokeCheckinFunction<TestSuiteResponse>("checkin-admin", {
        action: "run_tests",
        model: activeDraft?.claude_model || "claude-sonnet-5-5",
        ...(customTestsJson ? { tests: customTestsJson } : {}),
      }),
    onSuccess: (res) => {
      setTestSuiteResult(res);
      invalidateAll();
      if (res.all_passed) {
        toast.success(`All ${res.passed}/${res.total} reply-reader tests passed!`);
      } else {
        toast.warning(`${res.passed}/${res.total} reply-reader tests passed`);
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveSettingsMutation = useMutation({
    mutationFn: async (draft: CheckinSettingsRow) => {
      const { error } = await sb
        .from("checkin_settings")
        .update({
          watcher_mode: draft.watcher_mode,
          allowed_client_ids: draft.allowed_client_ids.trim(),
          sisu_team_id: Number(draft.sisu_team_id),
          sisu_admin_agent_id: Number(draft.sisu_admin_agent_id),
          agent_aliases: draft.agent_aliases.trim(),
          checkin_after_days: Number(draft.checkin_after_days),
          checkin_max_age_days: Number(draft.checkin_max_age_days),
          scan_start_hour: Number(draft.scan_start_hour),
          evening_hour: Number(draft.evening_hour),
          send_end_hour: Number(draft.send_end_hour),
          max_sends_per_run: Number(draft.max_sends_per_run),
          min_confidence: Number(draft.min_confidence),
          sign_followup_days: Number(draft.sign_followup_days),
          resched_followup_days: Number(draft.resched_followup_days),
          max_followups: Number(draft.max_followups),
          claude_model: draft.claude_model.trim(),
          tz_name: draft.tz_name.trim(),
          updated_by: user?.id ?? null,
        })
        .eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidateAll();
      toast.success("Check-in settings saved (change audited)");
    },
    onError: (err: any) => toast.error(err?.message || "Failed to save settings"),
  });

  // CSV Import Preview
  const importPreview = useMemo(() => {
    if (!importText.trim()) return null;
    return parseRosterImport(importText, hubAgents, rosterByAgentId);
  }, [importText, hubAgents, rosterByAgentId]);

  const importMutation = useMutation({
    mutationFn: async () => {
      if (!importPreview || importPreview.error) {
        throw new Error(importPreview?.error || "Nothing to import");
      }

      const rowsToUpsert = importPreview.rows.filter((r) => {
        if (!r.matchedAgent) return false;
        if (r.status === "new") return true;
        if (r.status === "existing_conflict") {
          return allowOverwriteExisting || selectedConflictIds.has(r.matchedAgent.id);
        }
        return false;
      });

      if (rowsToUpsert.length === 0) throw new Error("No rows selected to import");

      const payload = rowsToUpsert.map((r) => ({
        toolbox_agent_id: r.matchedAgent!.id,
        personal_cell: r.normalizedCell,
        sms_consent: r.consent,
        consent_date: r.consentDate,
        consent_collected_by: r.collectedBy || null,
        consent_method: "verbal",
      }));

      const { error } = await sb
        .from("checkin_agent_roster")
        .upsert(payload, { onConflict: "toolbox_agent_id" });
      if (error) throw error;

      await sb.from("checkin_log").insert({
        action: "roster_csv_imported",
        payload: {
          imported_count: payload.length,
          overwrote_existing: rowsToUpsert.filter((r) => r.status === "existing_conflict").length,
          unmatched: importPreview.rows.filter((r) => r.status === "unmatched").length,
        },
      });

      return payload.length;
    },
    onSuccess: (count) => {
      invalidateAll();
      toast.success(`Imported ${count} agent roster record${count === 1 ? "" : "s"}`);
      setImportOpen(false);
      setImportText("");
      setAllowOverwriteExisting(false);
      setSelectedConflictIds(new Set());
    },
    onError: (err: any) => toast.error(err?.message || "Import failed"),
  });

  // Filtered lists
  const filteredCheckins = useMemo(() => {
    return allCheckins.filter((c) => {
      const stageVal = c.stage || "outcome";
      if (checkinStageFilter !== "all" && stageVal !== checkinStageFilter) return false;
      if (checkinSearch.trim()) {
        const q = checkinSearch.toLowerCase();
        return (
          c.client_name.toLowerCase().includes(q) ||
          c.agent_first_name.toLowerCase().includes(q) ||
          c.client_id.includes(q) ||
          c.phone.slice(-4).includes(q)
        );
      }
      return true;
    });
  }, [allCheckins, checkinSearch, checkinStageFilter]);

  const filteredCandidates = useMemo(() => {
    const list = lastScan?.candidates || [];
    return list.filter((c) => {
      if (scanStatusFilter !== "all" && c.status !== scanStatusFilter) return false;
      if (scanSearch.trim()) {
        const q = scanSearch.toLowerCase();
        return (
          c.client_name.toLowerCase().includes(q) ||
          c.agent.toLowerCase().includes(q) ||
          c.client_id.includes(q)
        );
      }
      return true;
    });
  }, [lastScan, scanSearch, scanStatusFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of lastScan?.candidates || []) counts[c.status] = (counts[c.status] || 0) + 1;
    return counts;
  }, [lastScan]);

  const combinedRoster = useMemo(() => {
    return hubAgents
      .filter((a) => a.active)
      .map((agent) => {
        const roster = rosterByAgentId.get(agent.id) || null;
        const hasValidEmail = Boolean(
          agent.email && agent.email.trim().toLowerCase().endsWith("@mattsmithrealestategroup.com"),
        );
        const hasCell = Boolean(roster?.personal_cell);
        const consented = Boolean(roster?.personal_cell && roster?.sms_consent);
        return { agent, roster, hasValidEmail, hasCell, consented };
      })
      .filter((row) => {
        if (rosterFilter === "consented" && !row.consented) return false;
        if (rosterFilter === "needs_consent" && !(row.hasCell && !row.consented)) return false;
        if (rosterFilter === "no_cell" && row.hasCell) return false;
        if (rosterFilter === "opted_out" && !row.roster?.opted_out_twilio) return false;
        if (rosterFilter === "missing_email" && row.hasValidEmail) return false;
        if (rosterSearch.trim()) {
          const q = rosterSearch.toLowerCase();
          return (
            row.agent.name.toLowerCase().includes(q) ||
            (row.agent.email || "").toLowerCase().includes(q) ||
            (row.roster?.personal_cell || "").includes(q)
          );
        }
        return true;
      });
  }, [hubAgents, rosterByAgentId, rosterFilter, rosterSearch]);

  const rosterStats = useMemo(() => {
    const active = hubAgents.filter((a) => a.active);
    let withCell = 0;
    let consented = 0;
    let optedOut = 0;
    for (const a of active) {
      const r = rosterByAgentId.get(a.id);
      if (r?.personal_cell) withCell++;
      if (r?.personal_cell && r?.sms_consent) consented++;
      if (r?.opted_out_twilio) optedOut++;
    }
    return { total: active.length, withCell, consented, optedOut };
  }, [hubAgents, rosterByAgentId]);

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (logActionFilter !== "all" && l.action !== logActionFilter) return false;
      if (logSearch.trim()) {
        const q = logSearch.toLowerCase();
        return (
          String(l.action || "").toLowerCase().includes(q) ||
          String(l.client_id || "").includes(q) ||
          JSON.stringify(l.payload || {}).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [logs, logSearch, logActionFilter]);

  const distinctLogActions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.action))).sort(),
    [logs],
  );

  if (loading) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Loading...</div>;
  }
  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  const activeDraft = settingsDraft ?? settings ?? null;
  const isTestModeActive = !String(activeDraft?.allowed_client_ids || "")
    .split(",")
    .map((s) => s.trim())
    .includes("*");

  const openEditModal = (agent: ToolboxAgentLite, roster: ExtendedRosterRow | null) => {
    setEditingAgent({ agent, roster });
    setEditCell(roster?.personal_cell ? formatPhoneDisplay(roster.personal_cell) : "");
    setEditConsent(Boolean(roster?.sms_consent));
    setEditConsentDate(roster?.consent_date || new Date().toISOString().slice(0, 10));
    setEditCollectedBy(roster?.consent_collected_by || "");
    setEditNotes(roster?.notes || "");
  };

  const handleSaveEdit = () => {
    if (!editingAgent) return;
    const trimmedCell = editCell.trim();
    const normCell = trimmedCell ? normalizeUsPhone(trimmedCell) : null;
    if (trimmedCell && !normCell) {
      toast.error("Enter a valid 10-digit US personal cell number.");
      return;
    }
    saveRosterEntryMutation.mutate({
      toolbox_agent_id: editingAgent.agent.id,
      personal_cell: normCell,
      sms_consent: editConsent,
      consent_date: editConsent && editConsentDate ? editConsentDate : null,
      consent_collected_by: editCollectedBy.trim() || null,
      notes: editNotes.trim() || null,
      consent_method: "verbal",
    });
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImportText(String(reader.result || ""));
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleCustomTestsUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        if (!Array.isArray(parsed)) throw new Error("JSON must be an array of test cases");
        setCustomTestsJson(parsed);
        toast.success(`Loaded ${parsed.length} custom test cases from ${file.name}`);
      } catch (err: any) {
        toast.error(err?.message || "Invalid JSON file");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <div className="space-y-6">
      <PageHeader
        category="Administration"
        title="Appt Check-ins"
        description="Automated SISU appointment check-in system, agent texting roster, conversation log, and AI reply reader. Admin only."
        badge={
          <div className="flex items-center gap-1.5 flex-wrap">
            <Badge
              variant="outline"
              className={
                activeDraft?.watcher_mode === "live"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                  : activeDraft?.watcher_mode === "dry"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
                    : "border-zinc-500/40 bg-zinc-500/10 text-zinc-400"
              }
            >
              Mode: {(activeDraft?.watcher_mode || "dry").toUpperCase()}
            </Badge>
            <Badge
              variant="outline"
              className={
                isTestModeActive
                  ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                  : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              }
            >
              {isTestModeActive ? `Test Mode (${activeDraft?.allowed_client_ids})` : "All Clients (*)"}
            </Badge>
          </div>
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="destructive"
              size="sm"
              className="font-semibold"
              disabled={
                activeDraft?.watcher_mode === "off" || emergencyStopMutation.isPending
              }
              onClick={() => {
                if (
                  confirm(
                    "EMERGENCY STOP: Set watcher_mode = OFF immediately? Automated scans and evening sends will halt.",
                  )
                ) {
                  emergencyStopMutation.mutate();
                }
              }}
            >
              <OctagonAlert className="h-4 w-4 mr-1.5" />
              Emergency Stop
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => healthMutation.mutate()}
              disabled={healthMutation.isPending}
            >
              <HeartPulse
                className={`h-4 w-4 mr-1.5 ${healthMutation.isPending ? "animate-pulse" : ""}`}
              />
              Health Check
            </Button>
            <Button
              size="sm"
              className="bg-gold text-navy hover:bg-gold/90 font-semibold"
              onClick={() => dryScanMutation.mutate()}
              disabled={dryScanMutation.isPending}
            >
              <Play
                className={`h-4 w-4 mr-1.5 ${dryScanMutation.isPending ? "animate-spin" : ""}`}
              />
              {dryScanMutation.isPending ? "Scanning..." : "Run Dry Scan"}
            </Button>
          </div>
        }
      />

      {activeDraft?.watcher_mode === "dry" && (
        <Alert className="border-amber-500/40 bg-amber-500/10">
          <ShieldAlert className="h-4 w-4 text-amber-400" />
          <AlertTitle className="text-amber-200 text-sm font-semibold">
            Dry-Run Mode Active — No Texts Sent From Hub
          </AlertTitle>
          <AlertDescription className="text-xs text-amber-200/80">
            Keep <code className="font-mono">watcher_mode = dry</code> while the existing Cloudflare
            Worker is live. Turn the old Worker off and repoint Twilio&apos;s inbound webhook to{" "}
            <code className="font-mono">
              https://jxymjhmbaqstmrttjdib.supabase.co/functions/v1/checkin-twilio-inbound
            </code>{" "}
            before switching this hub to <code className="font-mono">live</code>.
          </AlertDescription>
        </Alert>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="overview" className="gap-1.5">
            <Activity className="h-3.5 w-3.5" /> Overview
          </TabsTrigger>
          <TabsTrigger value="checkins" className="gap-1.5">
            <MessageSquare className="h-3.5 w-3.5" /> Check-ins ({overviewStats.openCheckins})
          </TabsTrigger>
          <TabsTrigger value="roster" className="gap-1.5">
            <Users className="h-3.5 w-3.5" /> Agents &amp; Consent ({rosterStats.consented}/
            {rosterStats.total})
          </TabsTrigger>
          <TabsTrigger value="scan" className="gap-1.5">
            <Search className="h-3.5 w-3.5" /> Scan Report
          </TabsTrigger>
          <TabsTrigger value="flags" className="gap-1.5">
            <Flag className="h-3.5 w-3.5" /> Flags ({overviewStats.openFlags})
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-1.5">
            <ClipboardCheck className="h-3.5 w-3.5" /> Activity Log
          </TabsTrigger>
          <TabsTrigger value="test" className="gap-1.5">
            <FlaskConical className="h-3.5 w-3.5" /> Test Console
          </TabsTrigger>
          <TabsTrigger value="settings" className="gap-1.5">
            <Settings className="h-3.5 w-3.5" /> Settings
          </TabsTrigger>
        </TabsList>

        {/* ==================== 1. OVERVIEW ==================== */}
        <TabsContent value="overview" className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatTile label="Open Check-ins" value={overviewStats.openCheckins} />
            <StatTile label="Sent Today" value={overviewStats.sentToday} />
            <StatTile label="Replies Today" value={overviewStats.repliesToday} />
            <StatTile label="SISU Updates Today" value={overviewStats.sisuUpdatesToday} highlight />
            <StatTile
              label="Open Flags"
              value={overviewStats.openFlags}
              warn={overviewStats.openFlags > 0}
            />
            <StatTile
              label="Consented Agents"
              value={`${rosterStats.consented}/${rosterStats.total}`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <HealthCard
              title="SISU API"
              icon={<Activity className="h-4 w-4 text-gold" />}
              ok={healthResult?.sisu?.ok}
              status={healthResult?.sisu?.status}
              detail={
                healthResult?.sisu?.detail ||
                `Team ${activeDraft?.sisu_team_id ?? 1200} · Admin ${
                  activeDraft?.sisu_admin_agent_id ?? 6301
                }`
              }
            />
            <HealthCard
              title="AI Reply Reader (Claude)"
              icon={<Bot className="h-4 w-4 text-gold" />}
              ok={healthResult?.anthropic?.ok}
              status={healthResult?.anthropic?.status}
              detail={
                healthResult?.anthropic?.detail ||
                `Model: ${activeDraft?.claude_model ?? "claude-sonnet-5-5"}`
              }
            />
            <HealthCard
              title="Follow Up Boss"
              icon={<RefreshCw className="h-4 w-4 text-gold" />}
              ok={healthResult?.fub?.ok}
              status={healthResult?.fub?.status}
              detail={healthResult?.fub?.detail || "Enriches scheduled appt date & type"}
            />
            <HealthCard
              title="Twilio SMS"
              icon={<Phone className="h-4 w-4 text-gold" />}
              ok={healthResult?.twilio?.ok}
              status={healthResult?.twilio?.account_status}
              detail={
                healthResult?.twilio
                  ? `Send ready: ${healthResult.twilio.send_ready ? "Yes" : "No"} · Test phone: ${
                      healthResult.twilio.test_phone_set ? "Set" : "Not set"
                    }`
                  : "Click Health Check to verify Twilio secrets"
              }
            />
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Inbound Webhook Endpoint (For Cutover)</CardTitle>
              <CardDescription className="text-xs">
                Point Twilio number (573) 524-8715 / Messaging Service inbound webhook here when
                cutting over from Cloudflare:
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs font-mono bg-muted/40 rounded-md p-3 mx-6 mb-4 break-all">
              https://jxymjhmbaqstmrttjdib.supabase.co/functions/v1/checkin-twilio-inbound
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================== 2. CHECK-INS (+ CONVERSATION VIEW) ==================== */}
        <TabsContent value="checkins" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search client, agent, phone last 4..."
                  value={checkinSearch}
                  onChange={(e) => setCheckinSearch(e.target.value)}
                  className="pl-8 h-8 text-xs"
                />
              </div>
              <Select value={checkinStageFilter} onValueChange={setCheckinStageFilter}>
                <SelectTrigger className="w-44 h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Stages</SelectItem>
                  <SelectItem value="outcome">Outcome</SelectItem>
                  <SelectItem value="ask_signed">Ask Signed</SelectItem>
                  <SelectItem value="sign_followup">Sign Follow-up</SelectItem>
                  <SelectItem value="resched_followup">Resched Follow-up</SelectItem>
                </SelectContent>
              </Select>
              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                <Checkbox
                  checked={checkinShowClosed}
                  onCheckedChange={(v) => setCheckinShowClosed(Boolean(v))}
                />
                Show closed
              </label>
            </div>
          </div>

          <Card>
            <CardContent className="pt-4">
              <div className="rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Client</TableHead>
                      <TableHead className="text-xs">Agent / Phone</TableHead>
                      <TableHead className="text-xs">Appointment</TableHead>
                      <TableHead className="text-xs">Stage</TableHead>
                      <TableHead className="text-xs">Sent</TableHead>
                      <TableHead className="text-xs">Next Send</TableHead>
                      <TableHead className="text-xs text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredCheckins.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="text-center py-8 text-xs text-muted-foreground"
                        >
                          No check-ins found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredCheckins.map((c) => {
                        const hint = decodeTwilioHint(c.send_error);
                        return (
                          <TableRow key={c.id} className={c.closed_at ? "opacity-60" : ""}>
                            <TableCell className="text-xs font-medium">
                              <button
                                type="button"
                                onClick={() => setViewingCheckin(c)}
                                className="text-left hover:text-gold transition-colors"
                              >
                                <div className="font-semibold underline-offset-2 hover:underline">
                                  {c.client_name}
                                </div>
                                <div className="text-[10px] text-muted-foreground font-mono">
                                  #{c.client_id}
                                </div>
                              </button>
                            </TableCell>
                            <TableCell className="text-xs">
                              <div>{c.agent_first_name || `Agent #${c.agent_id}`}</div>
                              <div className="text-[10px] text-muted-foreground font-mono">
                                ••••{c.phone.slice(-4)}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs">
                              <div>{c.appt_label || c.appt_date}</div>
                              {c.appt_type && (
                                <div className="text-[10px] text-muted-foreground">
                                  {c.appt_type}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="text-xs space-y-1">
                              <div className="flex items-center gap-1 flex-wrap">
                                <Badge variant="secondary" className="text-[10px]">
                                  {c.stage || "outcome"}
                                </Badge>
                                {c.active && !c.closed_at && (
                                  <Badge className="bg-emerald-500/15 text-emerald-300 text-[10px]">
                                    Active
                                  </Badge>
                                )}
                                {c.paused && (
                                  <Badge
                                    variant="outline"
                                    className="border-amber-500/40 text-amber-400 text-[10px]"
                                  >
                                    Paused
                                  </Badge>
                                )}
                                {c.closed_at && (
                                  <Badge variant="outline" className="text-[10px]">
                                    Closed: {c.close_reason || "done"}
                                  </Badge>
                                )}
                              </div>
                              {c.send_error && (
                                <div className="text-[10px] text-red-400 max-w-[200px] truncate" title={c.send_error}>
                                  {hint || c.send_error}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="text-xs font-mono">{c.sent_count}</TableCell>
                            <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                              {c.closed_at
                                ? "—"
                                : format(new Date(c.send_after), "MMM d, h:mm a")}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => setViewingCheckin(c)}
                                  title="View Conversation"
                                >
                                  <MessageSquare className="h-3.5 w-3.5" />
                                </Button>
                                {!c.closed_at && (
                                  <>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 px-2 text-xs"
                                      onClick={() => togglePauseMutation.mutate(c)}
                                      title={c.paused ? "Resume" : "Pause"}
                                    >
                                      {c.paused ? (
                                        <Play className="h-3.5 w-3.5 text-emerald-400" />
                                      ) : (
                                        <Pause className="h-3.5 w-3.5 text-amber-400" />
                                      )}
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 px-2 text-xs"
                                      onClick={() => {
                                        setReschedCheckin(c);
                                        setNextSendInput(
                                          new Date(c.send_after).toISOString().slice(0, 16),
                                        );
                                      }}
                                      title="Change Next Send Time"
                                    >
                                      <CalendarClock className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 px-2 text-xs"
                                      disabled={
                                        activeDraft?.watcher_mode !== "live" ||
                                        resendNowMutation.isPending
                                      }
                                      onClick={() => {
                                        if (confirm(`Resend check-in SMS for ${c.client_name} now?`)) {
                                          resendNowMutation.mutate(c.id);
                                        }
                                      }}
                                      title="Resend Now (requires Live mode)"
                                    >
                                      <Send className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 px-2 text-xs text-red-400 hover:text-red-300"
                                      onClick={() => {
                                        setClosingCheckin(c);
                                        setCloseReasonInput("admin_closed");
                                      }}
                                      title="Close Check-in"
                                    >
                                      <XCircle className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================== 3. AGENTS & CONSENT (ROSTER) ==================== */}
        <TabsContent value="roster" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="secondary">Hub Agents: {rosterStats.total}</Badge>
              <Badge variant="outline" className="border-emerald-500/40 text-emerald-400">
                Consented &amp; Ready: {rosterStats.consented}
              </Badge>
              <Badge variant="outline" className="border-amber-500/40 text-amber-400">
                Needs Consent: {rosterStats.withCell - rosterStats.consented}
              </Badge>
              {rosterStats.optedOut > 0 && (
                <Badge variant="outline" className="border-red-500/40 text-red-400">
                  Twilio STOP: {rosterStats.optedOut}
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => syncRosterMutation.mutate()}
                disabled={syncRosterMutation.isPending}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 mr-1.5 ${
                    syncRosterMutation.isPending ? "animate-spin" : ""
                  }`}
                />
                Sync with SISU
              </Button>
              <Button
                size="sm"
                className="bg-gold text-navy hover:bg-gold/90 font-semibold"
                onClick={() => setImportOpen(true)}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" />
                Import CSV / Paste Sheet
              </Button>
            </div>
          </div>

          {/* SISU agents missing from Hub with one-click Add */}
          {rosterSyncReport && rosterSyncReport.sisu_agents_not_in_hub.length > 0 && (
            <Card className="border-amber-500/30 bg-amber-500/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-amber-300">
                  SISU Agents Not on Hub Roster ({rosterSyncReport.sisu_agents_not_in_hub.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  These active SISU agents did not match any Hub agent by{" "}
                  <code className="font-mono">@mattsmithrealestategroup.com</code> email.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {rosterSyncReport.sisu_agents_not_in_hub.map((name) => (
                  <Button
                    key={name}
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs border-amber-500/40 hover:border-gold"
                    onClick={() => {
                      setAddingMissingName(name);
                      setMissingEmail("");
                      setMissingCell("");
                      setMissingConsent(false);
                      setMissingCollectedBy("");
                    }}
                  >
                    <Plus className="h-3 w-3 mr-1" /> Add {name}
                  </Button>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="pt-4 space-y-3">
              <div className="flex flex-wrap gap-2 items-center">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search agent name, email, or phone..."
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    className="pl-8 h-8 text-xs"
                  />
                </div>
                <Select value={rosterFilter} onValueChange={setRosterFilter}>
                  <SelectTrigger className="w-52 h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Active Agents</SelectItem>
                    <SelectItem value="consented">Consented &amp; Ready</SelectItem>
                    <SelectItem value="needs_consent">Has Cell, Needs Consent</SelectItem>
                    <SelectItem value="no_cell">No Personal Cell</SelectItem>
                    <SelectItem value="opted_out">Twilio STOP Opted Out</SelectItem>
                    <SelectItem value="missing_email">Missing @msreg Email</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Agent (Hub Toolbox)</TableHead>
                      <TableHead className="text-xs">Email</TableHead>
                      <TableHead className="text-xs">Personal Cell</TableHead>
                      <TableHead className="text-xs">Consent / STOP</TableHead>
                      <TableHead className="text-xs">Collected</TableHead>
                      <TableHead className="text-xs">SISU ID</TableHead>
                      <TableHead className="text-xs text-right">Edit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {combinedRoster.map(({ agent, roster, hasValidEmail, consented }) => (
                      <TableRow key={agent.id}>
                        <TableCell className="text-xs font-medium">{agent.name}</TableCell>
                        <TableCell className="text-xs">
                          {agent.email ? (
                            <span className={hasValidEmail ? "" : "text-amber-400"}>
                              {agent.email}
                            </span>
                          ) : (
                            <span className="text-red-400">No email</span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs font-mono">
                          {roster?.personal_cell ? (
                            formatPhoneDisplay(roster.personal_cell)
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="flex items-center gap-1 flex-wrap">
                            {consented ? (
                              <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                                Consented
                              </Badge>
                            ) : roster?.personal_cell ? (
                              <Badge variant="outline" className="border-amber-500/40 text-amber-400">
                                Needs Consent
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                            {roster?.opted_out_twilio && (
                              <Badge variant="destructive" className="text-[10px]">
                                STOP
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {roster?.consent_date || roster?.consent_collected_by ? (
                            <div>
                              <div>{roster.consent_date || "—"}</div>
                              {roster.consent_collected_by && (
                                <div className="text-[10px]">by {roster.consent_collected_by}</div>
                              )}
                            </div>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-xs font-mono text-muted-foreground">
                          {roster?.sisu_agent_id || "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={() => openEditModal(agent, roster)}
                          >
                            <Edit2 className="h-3.5 w-3.5 mr-1" /> Edit
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================== 4. SCAN REPORT ==================== */}
        <TabsContent value="scan" className="space-y-4">
          <Card>
            <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <CardTitle className="text-base">Latest SISU Scan Report</CardTitle>
                <CardDescription className="text-xs">
                  {lastScan
                    ? `Scanned ${format(new Date(lastScan.at), "MMM d, yyyy h:mm a")} · Window: ${
                        lastScan.window.appt_set_from
                      } to ${lastScan.window.appt_set_to} · Mode: ${lastScan.mode.toUpperCase()} · FUB: ${
                        lastScan.fub_enabled ? "Enabled" : "Off"
                      }`
                    : "No scan report yet. Click Run Dry Scan to inspect open SISU appointments."}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {lastScan && (
                  <>
                    <Badge variant="secondary">SISU Rows: {lastScan.sisu_rows}</Badge>
                    <Badge variant="secondary">Open Unmet: {lastScan.open_count}</Badge>
                    <Badge variant="secondary">Created: {lastScan.created}</Badge>
                    <Badge variant="secondary">Closed: {lastScan.closed}</Badge>
                  </>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => dryScanMutation.mutate()}
                  disabled={dryScanMutation.isPending}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 mr-1.5 ${
                      dryScanMutation.isPending ? "animate-spin" : ""
                    }`}
                  />
                  Run Scan Now (Dry)
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {lastScan && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px] max-w-sm">
                      <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="Search client or agent..."
                        value={scanSearch}
                        onChange={(e) => setScanSearch(e.target.value)}
                        className="pl-8 h-8 text-xs"
                      />
                    </div>
                    <Select value={scanStatusFilter} onValueChange={setScanStatusFilter}>
                      <SelectTrigger className="w-56 h-8 text-xs">
                        <SelectValue placeholder="Filter by status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">
                          All statuses ({lastScan.candidates.length})
                        </SelectItem>
                        {Object.entries(statusCounts).map(([st, count]) => (
                          <SelectItem key={st} value={st}>
                            {st} ({count})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="rounded-lg border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs">Client</TableHead>
                          <TableHead className="text-xs">Agent</TableHead>
                          <TableHead className="text-xs">Appt Set</TableHead>
                          <TableHead className="text-xs">FUB Appt</TableHead>
                          <TableHead className="text-xs">First Text</TableHead>
                          <TableHead className="text-xs">Roster</TableHead>
                          <TableHead className="text-xs">Scan Status</TableHead>
                          <TableHead className="text-xs text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredCandidates.map((c) => (
                          <TableRow key={c.client_id}>
                            <TableCell className="text-xs font-medium">
                              <div>{c.client_name}</div>
                              <div className="text-[10px] text-muted-foreground font-mono">
                                #{c.client_id}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs">{c.agent}</TableCell>
                            <TableCell className="text-xs">
                              <div>{c.appt_set}</div>
                              <div className="text-[10px] text-muted-foreground">
                                {c.days_since_set}d ago
                              </div>
                            </TableCell>
                            <TableCell className="text-xs">
                              {c.fub_appt_date ? (
                                <div>
                                  <div>{c.fub_appt_date}</div>
                                  <div className="text-[10px] text-muted-foreground">
                                    {c.fub_appt_type || "Matched"} ({c.fub_match})
                                  </div>
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs">{c.first_text_on}</TableCell>
                            <TableCell className="text-xs">
                              <Badge
                                variant="outline"
                                className={
                                  c.roster === "consented"
                                    ? "border-emerald-500/40 text-emerald-400"
                                    : c.roster === "needs consent"
                                      ? "border-amber-500/40 text-amber-400"
                                      : "border-zinc-500/40 text-muted-foreground"
                                }
                              >
                                {c.roster}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs">
                              <Badge
                                variant="secondary"
                                className={
                                  c.status === "would text" || c.status === "check-in created"
                                    ? "bg-emerald-500/15 text-emerald-300"
                                    : ""
                                }
                              >
                                {c.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                onClick={() => {
                                  setPickingCandidate(c);
                                  setPickSendToAgent(c.roster === "consented");
                                  setPickAllowSisuWrite(true);
                                }}
                              >
                                <Send className="h-3 w-3 mr-1" /> Send
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================== 5. FLAGS (NOT MINE) ==================== */}
        <TabsContent value="flags" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-1.5">
                <Flag className="h-4 w-4 text-amber-400" /> &quot;Not My Client&quot; Flags
              </CardTitle>
              <CardDescription className="text-xs">
                Appointments flagged by agents as belonging to someone else. Reassign in SISU and
                mark resolved.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Date</TableHead>
                      <TableHead className="text-xs">Client</TableHead>
                      <TableHead className="text-xs">SISU Agent</TableHead>
                      <TableHead className="text-xs">Agent Reply</TableHead>
                      <TableHead className="text-xs">Status</TableHead>
                      <TableHead className="text-xs text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {flags.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={6}
                          className="text-center py-8 text-xs text-muted-foreground"
                        >
                          No flags raised.
                        </TableCell>
                      </TableRow>
                    ) : (
                      flags.map((f) => (
                        <TableRow key={f.id}>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {format(new Date(f.created_at), "MMM d, h:mm a")}
                          </TableCell>
                          <TableCell className="text-xs font-medium">
                            {f.client_name} <span className="font-mono text-muted-foreground">#{f.client_id}</span>
                          </TableCell>
                          <TableCell className="text-xs">
                            {f.agent_first_name || f.sisu_agent_id}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            &quot;{f.agent_reply}&quot;
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge
                              variant={f.status === "open" ? "destructive" : "outline"}
                              className="text-[10px]"
                            >
                              {f.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {f.status === "open" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => resolveFlagMutation.mutate(f.id)}
                                disabled={resolveFlagMutation.isPending}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-400" />
                                Resolve
                              </Button>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">Resolved</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================== 6. ACTIVITY LOG ==================== */}
        <TabsContent value="logs" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Activity Log (90-day retention)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2 items-center">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search action, client ID, or details..."
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    className="pl-8 h-8 text-xs"
                  />
                </div>
                <Select value={logActionFilter} onValueChange={setLogActionFilter}>
                  <SelectTrigger className="w-52 h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Actions</SelectItem>
                    {distinctLogActions.map((act) => (
                      <SelectItem key={act} value={act}>
                        {act}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Time</TableHead>
                      <TableHead className="text-xs">Action</TableHead>
                      <TableHead className="text-xs">Client</TableHead>
                      <TableHead className="text-xs">Phone</TableHead>
                      <TableHead className="text-xs">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLogs.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={5}
                          className="text-center py-6 text-xs text-muted-foreground"
                        >
                          No activity logged yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredLogs.map((l) => (
                        <TableRow key={l.id}>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {format(new Date(l.created_at), "MMM d, h:mm a")}
                          </TableCell>
                          <TableCell className="text-xs font-mono">{l.action}</TableCell>
                          <TableCell className="text-xs font-mono">{l.client_id || "—"}</TableCell>
                          <TableCell className="text-xs font-mono">
                            {l.phone_last4 ? `••••${l.phone_last4}` : "—"}
                          </TableCell>
                          <TableCell className="text-[11px] font-mono text-muted-foreground max-w-md truncate">
                            {JSON.stringify(l.payload)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================== 7. TEST CONSOLE ==================== */}
        <TabsContent value="test" className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Simulate Reply */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <Bot className="h-4 w-4 text-gold" /> Simulate Agent Reply (AI Reply Reader)
                </CardTitle>
                <CardDescription className="text-xs">
                  Tests the exact Claude prompt + all code-side safeguards in{" "}
                  <code className="font-mono">handleReply</code>. Dry run by default (nothing saved
                  to SISU or DB).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Target Context</Label>
                    <Select
                      value={simMode}
                      onValueChange={(v) => setSimMode(v as "synthetic" | "test_phone")}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="synthetic">Synthetic Appointment (No DB)</SelectItem>
                        <SelectItem value="test_phone">Active Queue on TEST_PHONE</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                      <Checkbox
                        checked={simDryRun}
                        onCheckedChange={(v) => setSimDryRun(Boolean(v))}
                      />
                      Dry run (no writes)
                    </label>
                  </div>
                </div>

                {simMode === "synthetic" && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Client Name</Label>
                      <Input
                        className="h-8 text-xs"
                        value={simClientName}
                        onChange={(e) => setSimClientName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Client Type</Label>
                      <Select
                        value={simClientType}
                        onValueChange={(v) => setSimClientType(v as "b" | "s")}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="b">Buyer (b)</SelectItem>
                          <SelectItem value="s">Seller (s)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Scheduled Appt Date (YYYY-MM-DD or unknown)</Label>
                      <Input
                        className="h-8 text-xs font-mono"
                        value={simApptDate}
                        onChange={(e) => setSimApptDate(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Stage</Label>
                      <Select value={simStage} onValueChange={setSimStage}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="outcome">outcome</SelectItem>
                          <SelectItem value="ask_signed">ask_signed</SelectItem>
                          <SelectItem value="sign_followup">sign_followup</SelectItem>
                          <SelectItem value="resched_followup">resched_followup</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <Label className="text-xs">Simulated Agent Text Reply</Label>
                  <Textarea
                    rows={2}
                    className="text-xs"
                    value={simReplyText}
                    onChange={(e) => setSimReplyText(e.target.value)}
                  />
                </div>

                <Button
                  size="sm"
                  className="bg-gold text-navy hover:bg-gold/90 font-semibold"
                  onClick={() => simulateMutation.mutate()}
                  disabled={simulateMutation.isPending}
                >
                  <Play className="h-3.5 w-3.5 mr-1.5" />
                  {simulateMutation.isPending ? "Running AI Reply Reader..." : "Simulate Reply"}
                </Button>

                {simResult && (
                  <div className="rounded-lg border bg-muted/30 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <Badge variant="secondary">Action: {simResult.action}</Badge>
                      {simResult.dry_run && <Badge variant="outline">Dry Run</Badge>}
                    </div>
                    <div>
                      <span className="font-semibold">Outgoing Reply:</span>
                      <p className="mt-0.5 text-foreground">{simResult.reply}</p>
                    </div>
                    {simResult.parsed && (
                      <pre className="text-[10px] font-mono bg-background/70 p-2 rounded overflow-x-auto">
                        {JSON.stringify(simResult.parsed, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Start Test Check-in & Schedule Controls */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Start Test Check-in (TEST_PHONE Only)</CardTitle>
                <CardDescription className="text-xs">
                  Queues or sends a check-in for a SISU client ID strictly to{" "}
                  <code className="font-mono">TEST_PHONE</code>. Never texts an agent directly from
                  here.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">SISU Client ID</Label>
                    <Input
                      className="h-8 text-xs font-mono"
                      value={startClientId}
                      onChange={(e) => setStartClientId(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Appt Date</Label>
                    <Input
                      type="date"
                      className="h-8 text-xs"
                      value={startApptDate}
                      onChange={(e) => setStartApptDate(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <Checkbox
                      checked={startSendSms}
                      onCheckedChange={(v) => setStartSendSms(Boolean(v))}
                    />
                    Actually send SMS to TEST_PHONE
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <Checkbox
                      checked={startQueueOnly}
                      onCheckedChange={(v) => setStartQueueOnly(Boolean(v))}
                    />
                    Queue only (do not activate)
                  </label>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => startTestMutation.mutate()}
                    disabled={startTestMutation.isPending}
                  >
                    <Send className="h-3.5 w-3.5 mr-1.5" />
                    {startTestMutation.isPending ? "Starting..." : "Start Test Check-in"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => clearTestPhoneMutation.mutate()}
                    disabled={clearTestPhoneMutation.isPending}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    Clear TEST_PHONE Queue
                  </Button>
                </div>

                <div className="pt-3 border-t space-y-2">
                  <div className="text-xs font-semibold">Manual Scheduler Trigger</div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        runScheduleMutation.mutate({ force_scan: true, ignore_hours: false })
                      }
                      disabled={runScheduleMutation.isPending}
                    >
                      Run Schedule (Respect Hours)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        runScheduleMutation.mutate({ force_scan: true, ignore_hours: true })
                      }
                      disabled={runScheduleMutation.isPending}
                    >
                      Run Schedule (Ignore Hours)
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Reply-Reader 28-Case Test Suite Runner */}
          <Card>
            <CardHeader className="pb-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <FlaskConical className="h-4 w-4 text-gold" /> AI Reply Reader Test Suite
                </CardTitle>
                <CardDescription className="text-xs">
                  Runs {customTestsJson ? `${customTestsJson.length} custom` : "28 built-in"} reply
                  cases against{" "}
                  <code className="font-mono">{activeDraft?.claude_model || "claude-sonnet-5-5"}</code>{" "}
                  with temperature 0. Re-run after any prompt or model change.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <label className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border border-border hover:border-gold cursor-pointer transition-colors">
                  <Upload className="h-3.5 w-3.5" />
                  Load reply-tests.json
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={handleCustomTestsUpload}
                  />
                </label>
                <Button
                  size="sm"
                  className="bg-gold text-navy hover:bg-gold/90 font-semibold"
                  onClick={() => runTestsMutation.mutate()}
                  disabled={runTestsMutation.isPending}
                >
                  <Play
                    className={`h-3.5 w-3.5 mr-1.5 ${
                      runTestsMutation.isPending ? "animate-spin" : ""
                    }`}
                  />
                  {runTestsMutation.isPending ? "Running Tests (~15s)..." : "Run Reply-Reader Tests"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {testSuiteResult && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 text-xs">
                    <Badge
                      className={
                        testSuiteResult.all_passed
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                          : "bg-red-500/20 text-red-300 border-red-500/40"
                      }
                    >
                      {testSuiteResult.passed} / {testSuiteResult.total} Passed
                    </Badge>
                    <span className="text-muted-foreground font-mono">
                      Model: {testSuiteResult.model}
                    </span>
                  </div>

                  <div className="rounded-lg border overflow-x-auto max-h-96">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs w-14">Status</TableHead>
                          <TableHead className="text-xs">Case</TableHead>
                          <TableHead className="text-xs">Reply</TableHead>
                          <TableHead className="text-xs">Outcome / Failures</TableHead>
                          <TableHead className="text-xs text-right">Time</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {testSuiteResult.results.map((r) => (
                          <TableRow key={r.id}>
                            <TableCell className="text-xs">
                              {r.passed ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                              ) : (
                                <XCircle className="h-4 w-4 text-red-400" />
                              )}
                            </TableCell>
                            <TableCell className="text-xs font-medium">
                              #{r.id} {r.name}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground max-w-[220px] truncate">
                              &quot;{r.reply}&quot;
                            </TableCell>
                            <TableCell className="text-xs">
                              {r.passed ? (
                                <span className="font-mono text-emerald-300">
                                  {r.parsed?.outcome}
                                  {r.parsed?.appt_met_date ? ` (${r.parsed.appt_met_date})` : ""}
                                </span>
                              ) : (
                                <div className="text-red-400 space-y-0.5">
                                  {r.failures.map((f, idx) => (
                                    <div key={idx}>{f}</div>
                                  ))}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="text-xs font-mono text-right text-muted-foreground">
                              {r.duration_ms}ms
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================== 8. SETTINGS & AUDIT TRAIL ==================== */}
        <TabsContent value="settings" className="space-y-4">
          {activeDraft && (
            <Card>
              <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Check-in Configuration</CardTitle>
                  <CardDescription className="text-xs">
                    All edits are logged to the Settings Audit Trail automatically.
                  </CardDescription>
                </div>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={activeDraft.watcher_mode === "off" || emergencyStopMutation.isPending}
                  onClick={() => {
                    if (confirm("EMERGENCY STOP: Set mode = OFF immediately?")) {
                      emergencyStopMutation.mutate();
                    }
                  }}
                >
                  <OctagonAlert className="h-4 w-4 mr-1.5" />
                  Emergency Stop (Mode = Off)
                </Button>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Watcher Mode</Label>
                    <Select
                      value={activeDraft.watcher_mode}
                      onValueChange={(v) => {
                        if (
                          v === "live" &&
                          !confirm(
                            "Switching to LIVE mode enables real check-ins & evening SMS sends. Confirm Cloudflare Worker is OFF before proceeding.",
                          )
                        ) {
                          return;
                        }
                        setSettingsDraft({
                          ...activeDraft,
                          watcher_mode: v as "off" | "dry" | "live",
                        });
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="off">off — disabled</SelectItem>
                        <SelectItem value="dry">dry — scan &amp; report only (safe)</SelectItem>
                        <SelectItem value="live">live — create check-ins &amp; send texts</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Allowed Client IDs (* = everyone)</Label>
                    <Input
                      className="h-9 text-xs font-mono"
                      value={activeDraft.allowed_client_ids}
                      onChange={(e) =>
                        setSettingsDraft({ ...activeDraft, allowed_client_ids: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">AI Reply Reader Model (Claude)</Label>
                    <Input
                      className="h-9 text-xs font-mono"
                      value={activeDraft.claude_model}
                      onChange={(e) =>
                        setSettingsDraft({ ...activeDraft, claude_model: e.target.value })
                      }
                    />
                    <div className="flex gap-1.5 pt-0.5">
                      {["claude-sonnet-5-5", "claude-haiku-5-5"].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setSettingsDraft({ ...activeDraft, claude_model: preset })
                          }
                          className="text-[10px] px-2 py-0.5 rounded border border-border hover:border-gold text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">SISU Team ID</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.sisu_team_id}
                      onChange={(e) =>
                        setSettingsDraft({ ...activeDraft, sisu_team_id: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">SISU Admin Agent ID</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.sisu_admin_agent_id}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...activeDraft,
                          sisu_admin_agent_id: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Agent Aliases (alias:target,...)</Label>
                    <Input
                      className="h-9 text-xs font-mono"
                      value={activeDraft.agent_aliases}
                      onChange={(e) =>
                        setSettingsDraft({ ...activeDraft, agent_aliases: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Check-in After Days (0 = same day)</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.checkin_after_days}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...activeDraft,
                          checkin_after_days: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Max Age Days</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.checkin_max_age_days}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...activeDraft,
                          checkin_max_age_days: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Timezone</Label>
                    <Input
                      className="h-9 text-xs font-mono"
                      value={activeDraft.tz_name}
                      onChange={(e) =>
                        setSettingsDraft({ ...activeDraft, tz_name: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Scan Start Hour (0-23)</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.scan_start_hour}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...activeDraft,
                          scan_start_hour: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Evening Send Hour (0-23)</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.evening_hour}
                      onChange={(e) =>
                        setSettingsDraft({ ...activeDraft, evening_hour: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Send End Hour (1-24)</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.send_end_hour}
                      onChange={(e) =>
                        setSettingsDraft({ ...activeDraft, send_end_hour: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Max Sends Per Run</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.max_sends_per_run}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...activeDraft,
                          max_sends_per_run: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Min AI Confidence (0-1)</Label>
                    <Input
                      type="number"
                      step="0.05"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.min_confidence}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...activeDraft,
                          min_confidence: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Max Clarifying Follow-ups</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.max_followups}
                      onChange={(e) =>
                        setSettingsDraft({ ...activeDraft, max_followups: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Sign Follow-up Days</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.sign_followup_days}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...activeDraft,
                          sign_followup_days: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Reschedule Follow-up Days</Label>
                    <Input
                      type="number"
                      className="h-9 text-xs font-mono"
                      value={activeDraft.resched_followup_days}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...activeDraft,
                          resched_followup_days: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    className="bg-gold text-navy hover:bg-gold/90 font-semibold"
                    onClick={() => saveSettingsMutation.mutate(activeDraft)}
                    disabled={saveSettingsMutation.isPending}
                  >
                    <Save className="h-4 w-4 mr-1.5" />
                    {saveSettingsMutation.isPending ? "Saving..." : "Save Settings"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Settings Change Audit Trail */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Settings Change Audit Trail</CardTitle>
            </CardHeader>
            <CardContent>
              {settingsAudit.length === 0 ? (
                <p className="text-xs text-muted-foreground">No settings changes recorded yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {settingsAudit.map((row) => {
                    const diffs: string[] = [];
                    for (const k of Object.keys(row.new_values || {})) {
                      if (JSON.stringify(row.old_values?.[k]) !== JSON.stringify(row.new_values?.[k])) {
                        diffs.push(
                          `${k}: ${JSON.stringify(row.old_values?.[k])} → ${JSON.stringify(
                            row.new_values?.[k],
                          )}`,
                        );
                      }
                    }
                    return (
                      <div key={row.id} className="rounded border p-2.5 flex flex-col gap-1">
                        <div className="flex justify-between text-[11px] text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {row.changed_by_email || "System"}
                          </span>
                          <span>{format(new Date(row.created_at), "MMM d, yyyy h:mm a")}</span>
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {diffs.join(" · ") || "Updated"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ==================== HAND-PICKED APPOINTMENT SEND MODAL ==================== */}
      <Dialog
        open={Boolean(pickingCandidate)}
        onOpenChange={(o) => !o && setPickingCandidate(null)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Send Check-in — {pickingCandidate?.client_name}{" "}
              <span className="text-xs font-mono text-muted-foreground">
                #{pickingCandidate?.client_id}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Agent: <strong>{pickingCandidate?.agent}</strong> · Appt:{" "}
              {pickingCandidate?.fub_appt_date
                ? `scheduled ${pickingCandidate.fub_appt_date} (${pickingCandidate.fub_appt_type || "FUB"})`
                : `set ${pickingCandidate?.appt_set}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-2">
              <Label className="text-xs">Send To</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={pickingCandidate?.roster !== "consented"}
                  onClick={() => setPickSendToAgent(true)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    pickSendToAgent && pickingCandidate?.roster === "consented"
                      ? "border-gold bg-gold/10 text-foreground"
                      : "border-border text-muted-foreground"
                  } disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  <div className="font-semibold">Agent&apos;s Consented Cell</div>
                  <div className="text-[11px] mt-0.5">
                    {pickingCandidate?.roster === "consented"
                      ? `Text ${pickingCandidate.agent} directly`
                      : `Blocked (${pickingCandidate?.roster})`}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPickSendToAgent(false)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    !pickSendToAgent
                      ? "border-gold bg-gold/10 text-foreground"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  <div className="font-semibold">TEST_PHONE Only</div>
                  <div className="text-[11px] mt-0.5">Route to your test cell</div>
                </button>
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer">
              <Checkbox
                checked={pickAllowSisuWrite}
                onCheckedChange={(v) => setPickAllowSisuWrite(Boolean(v))}
              />
              <span className="leading-snug">
                <span className="font-semibold text-foreground block">
                  Allow live SISU write when they reply
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Adds <code className="font-mono">#{pickingCandidate?.client_id}</code> to{" "}
                  <code className="font-mono">allowed_client_ids</code> so their reply updates SISU
                  (while keeping the rest of the team untouched).
                </span>
              </span>
            </label>

            <Alert className="border-amber-500/40 bg-amber-500/10">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <AlertTitle className="text-xs text-amber-200">Inbound Webhook Check</AlertTitle>
              <AlertDescription className="text-[11px] text-amber-200/80">
                Make sure Twilio&apos;s inbound webhook for (573) 524-8715 is pointed to{" "}
                <code className="font-mono">.../functions/v1/checkin-twilio-inbound</code> so their
                reply comes back to the Hub instead of Cloudflare.
              </AlertDescription>
            </Alert>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPickingCandidate(null)}>
              Cancel
            </Button>
            <Button
              className="bg-gold text-navy hover:bg-gold/90 font-semibold"
              disabled={sendCandidateMutation.isPending}
              onClick={() => pickingCandidate && sendCandidateMutation.mutate(pickingCandidate)}
            >
              <Send className="h-3.5 w-3.5 mr-1.5" />
              {sendCandidateMutation.isPending
                ? "Sending..."
                : pickSendToAgent
                  ? `Send Live SMS to ${pickingCandidate?.agent}`
                  : "Send SMS to TEST_PHONE"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================== CONVERSATION VIEW DIALOG ==================== */}
      <Dialog open={Boolean(viewingCheckin)} onOpenChange={(o) => !o && setViewingCheckin(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>
              Conversation — {viewingCheckin?.client_name}{" "}
              <span className="text-xs font-mono text-muted-foreground">
                #{viewingCheckin?.client_id}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Agent: {viewingCheckin?.agent_first_name || viewingCheckin?.agent_id} · Phone ••••
              {viewingCheckin?.phone.slice(-4)} · Stage: {viewingCheckin?.stage || "outcome"} · Appt:{" "}
              {viewingCheckin?.appt_label || viewingCheckin?.appt_date}
            </DialogDescription>
          </DialogHeader>

          <div className="overflow-y-auto space-y-3 pr-1 flex-1 py-2">
            {conversationMessages.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-6">
                No messages logged for this client yet.
              </p>
            ) : (
              conversationMessages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                    m.direction === "outbound"
                      ? "bg-card/80 border-gold/30 ml-6"
                      : "bg-muted/40 border-border mr-6"
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                    <span className="font-semibold uppercase tracking-wider">
                      {m.direction === "outbound" ? "US (Hub)" : "AGENT"}
                      {m.dry_run ? " · DRY RUN" : ""}
                    </span>
                    <span>{format(new Date(m.created_at), "MMM d, h:mm a")}</span>
                  </div>
                  <p className="text-foreground leading-relaxed whitespace-pre-wrap">{m.body}</p>
                  {m.error && <p className="text-[11px] text-red-400">Error: {m.error}</p>}
                  {m.parsed_json && (
                    <details className="pt-1">
                      <summary className="cursor-pointer text-[11px] text-gold font-medium">
                        AI Reply Reader JSON ({m.parsed_json.outcome}, conf{" "}
                        {m.parsed_json.confidence})
                      </summary>
                      <pre className="mt-1 p-2 rounded bg-background/80 text-[10px] font-mono overflow-x-auto">
                        {JSON.stringify(m.parsed_json, null, 2)}
                      </pre>
                    </details>
                  )}
                  {m.sisu_result && (
                    <details>
                      <summary className="cursor-pointer text-[11px] text-emerald-400 font-medium">
                        SISU Write Result
                      </summary>
                      <pre className="mt-1 p-2 rounded bg-background/80 text-[10px] font-mono overflow-x-auto">
                        {JSON.stringify(m.sisu_result, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ==================== CLOSE CHECK-IN MODAL ==================== */}
      <Dialog open={Boolean(closingCheckin)} onOpenChange={(o) => !o && setClosingCheckin(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Close Check-in — {closingCheckin?.client_name}</DialogTitle>
            <DialogDescription className="text-xs">
              Stops future reminders while keeping the conversation thread archived.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Close Reason</Label>
            <Input
              value={closeReasonInput}
              onChange={(e) => setCloseReasonInput(e.target.value)}
              placeholder="e.g. resolved_manually, duplicate, agent_requested"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClosingCheckin(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => closeCheckinMutation.mutate()}
              disabled={closeCheckinMutation.isPending}
            >
              Close Check-in
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================== CHANGE NEXT SEND TIME MODAL ==================== */}
      <Dialog open={Boolean(reschedCheckin)} onOpenChange={(o) => !o && setReschedCheckin(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change Next Send Time — {reschedCheckin?.client_name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Send After (Local Time)</Label>
            <Input
              type="datetime-local"
              value={nextSendInput}
              onChange={(e) => setNextSendInput(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReschedCheckin(null)}>
              Cancel
            </Button>
            <Button
              className="bg-gold text-navy hover:bg-gold/90 font-semibold"
              onClick={() => rescheduleSendMutation.mutate()}
              disabled={rescheduleSendMutation.isPending}
            >
              Save Time
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================== EDIT SINGLE AGENT ROSTER MODAL ==================== */}
      <Dialog open={Boolean(editingAgent)} onOpenChange={(o) => !o && setEditingAgent(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Texting Roster — {editingAgent?.agent.name}</DialogTitle>
            <DialogDescription className="text-xs">
              {editingAgent?.agent.email || "No @mattsmithrealestategroup.com email on file"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="rounded-lg border border-gold/30 bg-gold/5 p-3 text-xs space-y-1">
              <div className="font-semibold text-gold">Verbal Consent Script</div>
              <p className="italic text-foreground/90 leading-relaxed">{VERBAL_CONSENT_SCRIPT}</p>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Personal Cell Number (Do NOT use FUB number)</Label>
              <Input
                placeholder="(573) 555-1234"
                value={editCell}
                onChange={(e) => setEditCell(e.target.value)}
                className="font-mono"
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <div className="text-xs font-medium">Verbal SMS Consent Confirmed</div>
                <div className="text-[11px] text-muted-foreground">
                  Agent verbally agreed to the script above
                </div>
              </div>
              <Switch checked={editConsent} onCheckedChange={setEditConsent} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Consent Date</Label>
                <Input
                  type="date"
                  value={editConsentDate}
                  onChange={(e) => setEditConsentDate(e.target.value)}
                  className="text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Collected By</Label>
                <Input
                  placeholder="e.g. Susan"
                  value={editCollectedBy}
                  onChange={(e) => setEditCollectedBy(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Admin Notes (optional)</Label>
              <Input
                placeholder="Optional note..."
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingAgent(null)}>
              Cancel
            </Button>
            <Button
              className="bg-gold text-navy hover:bg-gold/90 font-semibold"
              onClick={handleSaveEdit}
              disabled={saveRosterEntryMutation.isPending}
            >
              {saveRosterEntryMutation.isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================== ADD MISSING SISU AGENT MODAL ==================== */}
      <Dialog
        open={Boolean(addingMissingName)}
        onOpenChange={(o) => !o && setAddingMissingName(null)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Agent to Hub &amp; Texting Roster — {addingMissingName}</DialogTitle>
            <DialogDescription className="text-xs">
              Creates the agent in <code className="font-mono">toolbox_agents</code> and adds their
              texting consent record.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="rounded-lg border border-gold/30 bg-gold/5 p-3 text-xs space-y-1">
              <div className="font-semibold text-gold">Verbal Consent Script</div>
              <p className="italic text-foreground/90 leading-relaxed">{VERBAL_CONSENT_SCRIPT}</p>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">@mattsmithrealestategroup.com Email (matching SISU)</Label>
              <Input
                value={missingEmail}
                onChange={(e) => setMissingEmail(e.target.value)}
                placeholder="name@mattsmithrealestategroup.com"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Personal Cell (optional)</Label>
              <Input
                value={missingCell}
                onChange={(e) => setMissingCell(e.target.value)}
                placeholder="(573) 555-1234"
                className="font-mono"
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="text-xs font-medium">Verbal Consent Confirmed</span>
              <Switch checked={missingConsent} onCheckedChange={setMissingConsent} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Collected By</Label>
              <Input
                value={missingCollectedBy}
                onChange={(e) => setMissingCollectedBy(e.target.value)}
                placeholder="e.g. Susan"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddingMissingName(null)}>
              Cancel
            </Button>
            <Button
              className="bg-gold text-navy hover:bg-gold/90 font-semibold"
              onClick={() => addMissingAgentMutation.mutate()}
              disabled={addMissingAgentMutation.isPending}
            >
              Add Agent
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================== ONE-TIME CSV / PASTE ROSTER IMPORTER ==================== */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-4xl max-h-[88vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Import Texting Roster (CSV or Paste from Google Sheets)</DialogTitle>
            <DialogDescription className="text-xs">
              Matches rows to existing Hub agents (<code className="font-mono">toolbox_agents</code>
              ) by <code className="font-mono">@mattsmithrealestategroup.com</code> email. Existing
              roster entries are <strong>skipped by default</strong> unless you explicitly choose to
              overwrite them.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 overflow-y-auto pr-1 flex-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <Label className="text-xs">
                Paste sheet rows (header: Name, Email, Personal Cell, Consent, Consent Date,
                Collected By)
              </Label>
              <label className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border border-border hover:border-gold cursor-pointer transition-colors">
                <Upload className="h-3.5 w-3.5" />
                Upload .CSV
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  className="hidden"
                  onChange={handleCsvFileUpload}
                />
              </label>
            </div>

            <Textarea
              rows={5}
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                setAllowOverwriteExisting(false);
                setSelectedConflictIds(new Set());
              }}
              placeholder={`Name\tEmail\tPersonal Cell\tConsent\tConsent Date\tCollected By\nJane Doe\tjane@mattsmithrealestategroup.com\t573-555-0199\tY\t2026-11-24\tSusan`}
              className="font-mono text-xs"
            />

            {importPreview?.error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle className="text-xs">Could not parse roster</AlertTitle>
                <AlertDescription className="text-xs">{importPreview.error}</AlertDescription>
              </Alert>
            )}

            {importPreview && !importPreview.error && (
              <div className="space-y-3">
                {(() => {
                  const newRows = importPreview.rows.filter((r) => r.status === "new");
                  const conflicts = importPreview.rows.filter(
                    (r) => r.status === "existing_conflict",
                  );
                  const unmatched = importPreview.rows.filter((r) => r.status === "unmatched");
                  const invalidPhones = importPreview.rows.filter((r) => r.phoneInvalid);

                  return (
                    <>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                          New Matches: {newRows.length}
                        </Badge>
                        <Badge variant="outline" className="border-amber-500/40 text-amber-400">
                          Existing Conflicts: {conflicts.length}
                        </Badge>
                        <Badge variant="outline" className="border-red-500/40 text-red-400">
                          Unmatched: {unmatched.length}
                        </Badge>
                        {invalidPhones.length > 0 && (
                          <Badge variant="outline" className="border-red-500/40 text-red-400">
                            Invalid Phones: {invalidPhones.length}
                          </Badge>
                        )}
                      </div>

                      {conflicts.length > 0 && (
                        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                          <Checkbox
                            id="overwrite-existing"
                            checked={allowOverwriteExisting}
                            onCheckedChange={(v) => setAllowOverwriteExisting(Boolean(v))}
                          />
                          <label htmlFor="overwrite-existing" className="cursor-pointer leading-snug">
                            <span className="font-semibold text-amber-200">
                              Overwrite all {conflicts.length} existing roster row
                              {conflicts.length === 1 ? "" : "s"}
                            </span>
                            <span className="block text-amber-200/80 text-[11px] mt-0.5">
                              Unchecked by default so existing personal cells and consent records
                              are never overwritten automatically.
                            </span>
                          </label>
                        </div>
                      )}

                      <div className="rounded-lg border overflow-x-auto max-h-72">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="text-xs w-10">Save</TableHead>
                              <TableHead className="text-xs">Status</TableHead>
                              <TableHead className="text-xs">Agent / Email</TableHead>
                              <TableHead className="text-xs">Incoming Cell</TableHead>
                              <TableHead className="text-xs">Consent</TableHead>
                              <TableHead className="text-xs">Notes / Existing</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {importPreview.rows.map((r) => {
                              const willImport =
                                r.status === "new" ||
                                (r.status === "existing_conflict" &&
                                  (allowOverwriteExisting ||
                                    Boolean(
                                      r.matchedAgent && selectedConflictIds.has(r.matchedAgent.id),
                                    )));

                              return (
                                <TableRow key={r.rowIndex}>
                                  <TableCell className="text-xs">
                                    {r.status === "new" && (
                                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                    )}
                                    {r.status === "unmatched" && (
                                      <XCircle className="h-4 w-4 text-red-400" />
                                    )}
                                    {r.status === "existing_conflict" && r.matchedAgent && (
                                      <Checkbox
                                        checked={willImport}
                                        disabled={allowOverwriteExisting}
                                        onCheckedChange={(checked) => {
                                          const next = new Set(selectedConflictIds);
                                          if (checked) next.add(r.matchedAgent!.id);
                                          else next.delete(r.matchedAgent!.id);
                                          setSelectedConflictIds(next);
                                        }}
                                      />
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    {r.status === "new" && (
                                      <Badge className="bg-emerald-500/15 text-emerald-300 text-[10px]">
                                        New Match
                                      </Badge>
                                    )}
                                    {r.status === "existing_conflict" && (
                                      <Badge
                                        variant="outline"
                                        className="border-amber-500/40 text-amber-400 text-[10px]"
                                      >
                                        {willImport ? "Will Overwrite" : "Skip Existing"}
                                      </Badge>
                                    )}
                                    {r.status === "unmatched" && (
                                      <Badge
                                        variant="outline"
                                        className="border-red-500/40 text-red-400 text-[10px]"
                                      >
                                        Unmatched
                                      </Badge>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    <div className="font-medium">
                                      {r.matchedAgent?.name || r.rawName || "—"}
                                    </div>
                                    <div className="text-[10px] text-muted-foreground">
                                      {r.rawEmail || "no email"}
                                    </div>
                                  </TableCell>
                                  <TableCell className="text-xs font-mono">
                                    {r.normalizedCell ? (
                                      formatPhoneDisplay(r.normalizedCell)
                                    ) : r.phoneInvalid ? (
                                      <span className="text-red-400">Invalid: {r.rawCell}</span>
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    {r.consent ? "Yes" : "No"}
                                    {r.consentDate ? ` (${r.consentDate})` : ""}
                                  </TableCell>
                                  <TableCell className="text-[11px] text-muted-foreground">
                                    {r.status === "unmatched" && (
                                      <span className="text-red-400">{r.unmatchedReason}</span>
                                    )}
                                    {r.status === "existing_conflict" && r.existingRoster && (
                                      <span>
                                        Existing:{" "}
                                        {r.existingRoster.personal_cell
                                          ? formatPhoneDisplay(r.existingRoster.personal_cell)
                                          : "no cell"}
                                        , consent={r.existingRoster.sms_consent ? "Y" : "N"}
                                      </span>
                                    )}
                                    {r.status === "new" && r.collectedBy && (
                                      <span>Collected by {r.collectedBy}</span>
                                    )}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>

          <DialogFooter className="pt-2 border-t">
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-gold text-navy hover:bg-gold/90 font-semibold"
              disabled={!importPreview || Boolean(importPreview.error) || importMutation.isPending}
              onClick={() => importMutation.mutate()}
            >
              {importMutation.isPending ? "Importing..." : "Confirm & Import Selected"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatTile({
  label,
  value,
  highlight,
  warn,
}: {
  label: string;
  value: number | string;
  highlight?: boolean;
  warn?: boolean;
}) {
  return (
    <Card className="bg-card/60">
      <CardContent className="p-3.5">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        <div
          className={`text-xl font-bold mt-1 ${
            warn ? "text-amber-400" : highlight ? "text-emerald-400" : "text-foreground"
          }`}
        >
          {value}
        </div>
      </CardContent>
    </Card>
  );
}

function HealthCard({
  title,
  icon,
  ok,
  status,
  detail,
}: {
  title: string;
  icon: React.ReactNode;
  ok?: boolean;
  status?: string;
  detail: string;
}) {
  return (
    <Card className="bg-card/60">
      <CardContent className="p-4 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            {icon}
            {title}
          </div>
          {status !== undefined ? (
            <Badge
              variant="outline"
              className={
                ok
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-[10px]"
                  : "border-red-500/40 bg-red-500/10 text-red-400 text-[10px]"
              }
            >
              {status}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[10px] text-muted-foreground">
              Unchecked
            </Badge>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground leading-snug">{detail}</p>
      </CardContent>
    </Card>
  );
}
