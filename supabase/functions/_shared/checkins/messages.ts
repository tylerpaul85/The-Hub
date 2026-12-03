import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { CheckinPendingRow, ParsedReply } from "./types.ts";

// Exact helpers and outgoing SMS wording ported verbatim from reference/original-worker.js

export const BRAND_SUFFIX = "Matt Smith Real Estate Group";
export const MET_FORM_REMINDER = "Reminder: please fill out your SISU Met form for Melanie.";
export const SENT_OUT =
  /\b(send|sending|sent|being sent|docusign|dotloop|out for signature|waiting on signatures?)\b/i;
export const LOST_RE =
  /\b(lost|no longer|not working with|went with another|another agent|not moving|dead lead|fell through)\b/i;

export const isSigningStage = (i: { stage?: string | null }) =>
  i.stage === "ask_signed" || i.stage === "sign_followup";

export const isSeller = (i: { client_type?: string; appt_type?: string }) =>
  i.client_type ? i.client_type === "s" : /seller|listing/i.test(i.appt_type || "");

export const agreementOf = (i: { client_type?: string; appt_type?: string }) =>
  isSeller(i) ? "listing agreement" : "buyer agreement";

export const agreementLabel = (
  parsed: Partial<ParsedReply>,
  i: { client_type?: string; appt_type?: string },
) =>
  parsed.agreement_type === "listing_agreement"
    ? "Listing agreement"
    : parsed.agreement_type === "buyer_agreement"
      ? "Buyer agreement"
      : isSeller(i)
        ? "Listing agreement"
        : "Buyer agreement";

export const listingGoingOut = (
  item: { client_type?: string; appt_type?: string },
  text: string | null | undefined,
  parsed: Partial<ParsedReply>,
) =>
  isSeller(item) && (SENT_OUT.test(text || "") || SENT_OUT.test(parsed.next_step || ""));

export const reschedQuestion = (item: { client_name: string }) =>
  `did the appt with ${item.client_name} get rescheduled? Reply with the new date, or "lost" if they're no longer working with you.`;

export function queueOrder<T extends CheckinPendingRow>(items: T[]): T[] {
  const key = (i: T) =>
    `${isSigningStage(i) || i.stage === "resched_followup" ? 1 : 0}|${i.appt_set || ""}|${
      i.created_at || ""
    }`;
  return [...items].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

export async function withOptOutNotice(
  supabase: SupabaseClient,
  phone: string,
  msg: string,
): Promise<string> {
  if (/reply stop/i.test(msg)) return msg;
  const { data } = await supabase
    .from("checkin_optout_notices")
    .select("phone")
    .eq("phone", phone)
    .maybeSingle();
  if (data) return msg;
  await supabase
    .from("checkin_optout_notices")
    .upsert({ phone, sent_at: new Date().toISOString() }, { onConflict: "phone" });
  return `${msg}${/[.?!)]$/.test(msg) ? "" : "."} Reply STOP to opt out.`;
}

export function checkinMessage(
  n: number,
  item: Pick<
    CheckinPendingRow,
    "agent_first_name" | "stage" | "client_name" | "appt_label" | "client_type" | "appt_type"
  >,
  openCount = 1,
  _today = "",
): string {
  const first = item.agent_first_name || "there";
  if (item.stage === "resched_followup") {
    return `Hi ${first}, ${reschedQuestion(item)} - Matt Smith Real Estate Group`;
  }
  if (isSigningStage(item)) {
    return `Hi ${first}, did ${item.client_name} sign the ${agreementOf(item)} yet? - Matt Smith Real Estate Group`;
  }
  const appt = `your appt with ${item.client_name} ${item.appt_label || ""}`.trim();
  const queueNote = openCount > 1 ? ` (1 of ${openCount} open appts)` : "";
  if (n === 1) {
    return `Hi ${first}, how did ${appt} go?${queueNote} - Matt Smith Real Estate Group`;
  }
  return `Hi ${first}, just following up: how did ${appt} go?${queueNote} - Matt Smith Real Estate Group`;
}

export function pickByName<T extends { client_name: string }>(
  pending: T[],
  text: string,
): T | null {
  const words = new Set(
    text
      .toLowerCase()
      .split(/[^a-z']+/)
      .filter(Boolean),
  );
  const hits = pending.filter((p) =>
    String(p.client_name)
      .toLowerCase()
      .split(/[^a-z']+/)
      .some((t) => t.length > 2 && words.has(t)),
  );
  return hits.length === 1 ? hits[0] : null;
}

export function mentionsDay(text: string): boolean {
  return /\b(mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat|sun)(day)?\b|\b(today|tonight|yesterday|last night)\b|\bthis (morning|afternoon|evening)\b|\b\d{1,2}[\/-]\d{1,2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}(st|nd|rd|th)\b/i.test(
    String(text),
  );
}

export function cleanReaction(text: string): string {
  const t = String(text).trim();
  let m = /^([\s\S]{1,24}?)\s+to\s+[“"][\s\S]*[”"]$/.exec(t);
  if (m) return `${m[1].trim()} (a reaction to our last text)`;
  m = /^(Liked|Loved|Laughed at|Emphasized|Questioned|Disliked)\s+[“"][\s\S]*[”"]$/i.exec(t);
  if (m) return `${m[1]} (a reaction to our last text)`;
  return t;
}
