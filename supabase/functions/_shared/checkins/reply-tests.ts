import type { ConversationLine, ParsedReply, ReplyOutcome } from "./types.ts";

export interface ReplyTestCase {
  id: string;
  name: string;
  today: { date: string; weekday: string };
  client: string;
  appt_set: string;
  appt_date: string;
  appt_type?: string;
  lead_source?: string;
  conversation?: ConversationLine[];
  reply: string;
  expect: {
    outcome?: ReplyOutcome | ReplyOutcome[];
    appt_met_date?: string | null;
    signed?: boolean | null;
    signed_date?: string | null;
    agreement_type?: "buyer_agreement" | "listing_agreement" | null;
    reschedule_date?: string | null;
    other_client_mentioned_not_null?: boolean;
    has_answer?: boolean;
    answer_excludes?: string[];
    min_confidence?: number;
    max_confidence?: number;
    has_clarifying_question?: boolean;
  };
}

/**
 * 28-case reply-reader test suite covering every rule in SYSTEM_PROMPT.
 * Reference date for most cases: Tuesday, 2026-11-24.
 * (Admins can also paste/upload Ben's reply-tests.json directly in the Test Console.)
 */
export const DEFAULT_REPLY_TESTS: ReplyTestCase[] = [
  {
    id: "01",
    name: "Met Monday, signed BBA, showing today",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Susan Steg",
    appt_set: "2026-11-20",
    appt_date: "unknown",
    reply: "Met Monday signed bba and showing a house today",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-23",
      signed: true,
      signed_date: "2026-11-23",
      agreement_type: "buyer_agreement",
      min_confidence: 0.75,
    },
  },
  {
    id: "02",
    name: "Went well with no day and no signing mentioned",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Susan Steg",
    appt_set: "2026-11-20",
    appt_date: "unknown",
    reply: "went great!",
    expect: {
      outcome: "met",
      appt_met_date: null,
      signed: null,
      has_clarifying_question: true,
    },
  },
  {
    id: "03",
    name: "Met today, not ready to sign",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "David Harker",
    appt_set: "2026-11-22",
    appt_date: "2026-11-24",
    reply: "Met today, not ready to sign yet wants to look at a couple homes first",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-24",
      signed: false,
      signed_date: null,
      min_confidence: 0.75,
    },
  },
  {
    id: "04",
    name: "Took the listing (signed must stay null, not true)",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Mark Reynolds",
    appt_set: "2026-11-19",
    appt_date: "2026-11-23",
    appt_type: "Seller Listing Consultation",
    reply: "Met yesterday and got the listing!",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-23",
      signed: null,
      agreement_type: "listing_agreement",
      min_confidence: 0.75,
    },
  },
  {
    id: "05",
    name: "Listing agreement explicitly signed at appt",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Mark Reynolds",
    appt_set: "2026-11-19",
    appt_date: "2026-11-23",
    appt_type: "Seller Listing Consultation",
    reply: "Met yesterday, listing agreement signed",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-23",
      signed: true,
      signed_date: "2026-11-23",
      agreement_type: "listing_agreement",
      min_confidence: 0.75,
    },
  },
  {
    id: "06",
    name: "Sending agreement tonight (signed = false)",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Sarah Miller",
    appt_set: "2026-11-20",
    appt_date: "2026-11-24",
    reply: "Met this morning, sending the buyer agreement over on DocuSign tonight",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-24",
      signed: false,
      signed_date: null,
      min_confidence: 0.75,
    },
  },
  {
    id: "07",
    name: "Follow-up answer: signed at the appt",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Mark Reynolds",
    appt_set: "2026-11-19",
    appt_date: "2026-11-23",
    appt_type: "Seller Listing Consultation",
    conversation: [
      { w: "us", t: "Hi Tyler, did you meet with Mark Reynolds on 11/23? Reply YES or NO." },
      { w: "agent", t: "Met yesterday and got the listing" },
      {
        w: "us",
        t: "Got it, SISU updated for Mark Reynolds: Appt met 11/23 ✅. Did they sign the listing agreement at the appointment, or is it being sent out to sign?",
      },
    ],
    reply: "signed at the appt",
    expect: {
      signed: true,
      signed_date: "2026-11-23",
    },
  },
  {
    id: "08",
    name: "Follow-up answer: DocuSign being sent out",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Mark Reynolds",
    appt_set: "2026-11-19",
    appt_date: "2026-11-23",
    appt_type: "Seller Listing Consultation",
    conversation: [
      { w: "us", t: "Hi Tyler, did you meet with Mark Reynolds on 11/23? Reply YES or NO." },
      { w: "agent", t: "Met yesterday and took the listing" },
      {
        w: "us",
        t: "Got it, SISU updated for Mark Reynolds: Appt met 11/23 ✅. Did they sign the listing agreement at the appointment, or is it being sent out to sign?",
      },
    ],
    reply: "sending it over on docusign",
    expect: {
      signed: false,
    },
  },
  {
    id: "09",
    name: "No show without reschedule",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Jake Dawson",
    appt_set: "2026-11-20",
    appt_date: "2026-11-24",
    reply: "total no show, ghosted me",
    expect: {
      outcome: "no_show",
      appt_met_date: null,
      reschedule_date: null,
      min_confidence: 0.75,
    },
  },
  {
    id: "10",
    name: "No show + rescheduled to Friday -> outcome rescheduled",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Jake Dawson",
    appt_set: "2026-11-20",
    appt_date: "2026-11-24",
    reply: "he no showed today so we moved it to friday",
    expect: {
      outcome: "rescheduled",
      reschedule_date: "2026-11-27",
      min_confidence: 0.75,
    },
  },
  {
    id: "11",
    name: "Appointment hasn't happened yet (upcoming Friday)",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Emily Clark",
    appt_set: "2026-11-21",
    appt_date: "unknown",
    reply: "haven't met yet, it's not till friday",
    expect: {
      outcome: "rescheduled",
      reschedule_date: "2026-11-27",
      min_confidence: 0.75,
    },
  },
  {
    id: "12",
    name: "Rescheduled with no date given -> ask when",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Emily Clark",
    appt_set: "2026-11-21",
    appt_date: "2026-11-24",
    reply: "they had to reschedule, waiting on a new time",
    expect: {
      outcome: "rescheduled",
      reschedule_date: null,
      has_clarifying_question: true,
    },
  },
  {
    id: "13",
    name: "Already met + future showing planned -> outcome met (not rescheduled)",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Chris Vance",
    appt_set: "2026-11-20",
    appt_date: "2026-11-24",
    reply: "met today, going to show them houses friday",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-24",
      reschedule_date: null,
      min_confidence: 0.75,
    },
  },
  {
    id: "14",
    name: "Cancelled — went with another agent",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Tom Baker",
    appt_set: "2026-11-18",
    appt_date: "2026-11-23",
    reply: "cancelled, they went with another agent",
    expect: {
      outcome: "cancelled",
      appt_met_date: null,
      min_confidence: 0.75,
    },
  },
  {
    id: "15",
    name: "Skip — busy / check later",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Karen White",
    appt_set: "2026-11-18",
    appt_date: "unknown",
    reply: "busy right now, I'd have to check my calendar later",
    expect: {
      outcome: "skip",
      has_clarifying_question: false,
    },
  },
  {
    id: "16",
    name: "Skip keyword directly",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Karen White",
    appt_set: "2026-11-18",
    appt_date: "unknown",
    reply: "skip",
    expect: {
      outcome: "skip",
      has_clarifying_question: false,
    },
  },
  {
    id: "17",
    name: "Not mine — unrecognized client",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Mystery Lead",
    appt_set: "2026-11-15",
    appt_date: "unknown",
    reply: "I don't recognize that name at all, not my client",
    expect: {
      outcome: "not_mine",
      has_clarifying_question: false,
    },
  },
  {
    id: "18",
    name: "Question — who is that? (must not invent missing facts)",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Rachel Green",
    appt_set: "2026-11-19",
    appt_date: "unknown",
    lead_source: "Zillow",
    reply: "who is that?",
    expect: {
      outcome: "question",
      has_answer: true,
      has_clarifying_question: false,
    },
  },
  {
    id: "19",
    name: "Question — call me",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Rachel Green",
    appt_set: "2026-11-19",
    appt_date: "unknown",
    reply: "can you call me",
    expect: {
      outcome: "question",
      has_answer: true,
      has_clarifying_question: false,
    },
  },
  {
    id: "20",
    name: "Other client mentioned overrides met",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Susan Steg",
    appt_set: "2026-11-20",
    appt_date: "unknown",
    reply: "met with the johnsons yesterday and they signed",
    expect: {
      outcome: "unclear",
      other_client_mentioned_not_null: true,
      has_clarifying_question: true,
    },
  },
  {
    id: "21",
    name: "iPhone reaction acknowledgement -> unclear",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Susan Steg",
    appt_set: "2026-11-20",
    appt_date: "unknown",
    reply: "Liked (a reaction to our last text)",
    expect: {
      outcome: "unclear",
      has_clarifying_question: true,
    },
  },
  {
    id: "22",
    name: "Bare thumbs up emoji -> unclear",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Susan Steg",
    appt_set: "2026-11-20",
    appt_date: "unknown",
    reply: "👍",
    expect: {
      outcome: "unclear",
      has_clarifying_question: true,
    },
  },
  {
    id: "23",
    name: "Bare weekday in past (met Friday before Tuesday 11/24 = 11/20)",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Dan Carter",
    appt_set: "2026-11-18",
    appt_date: "unknown",
    reply: "met friday, signed buyer rep",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-20",
      signed: true,
      signed_date: "2026-11-20",
      agreement_type: "buyer_agreement",
      min_confidence: 0.75,
    },
  },
  {
    id: "24",
    name: "Last week + Tuesday (prev Mon-Sun week = 2026-11-17)",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Dan Carter",
    appt_set: "2026-11-12",
    appt_date: "unknown",
    reply: "met tuesday last week",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-17",
      min_confidence: 0.75,
    },
  },
  {
    id: "25",
    name: "Vague timeframe 'last week' with no day -> appt_met_date null",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Dan Carter",
    appt_set: "2026-11-12",
    appt_date: "unknown",
    reply: "yeah we met sometime last week",
    expect: {
      outcome: "met",
      appt_met_date: null,
      has_clarifying_question: true,
    },
  },
  {
    id: "26",
    name: "Hedged date 'I think it was monday' counts with confidence >= 0.75",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Dan Carter",
    appt_set: "2026-11-18",
    appt_date: "unknown",
    reply: "I think it was monday, not ready to sign yet",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-23",
      signed: false,
      min_confidence: 0.75,
    },
  },
  {
    id: "27",
    name: "Multi-turn: 'she signed' earlier + 'thursday' now -> met & signed 11/19",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Laura Palmer",
    appt_set: "2026-11-15",
    appt_date: "unknown",
    conversation: [
      { w: "us", t: "Hi Alex, did you meet with Laura Palmer (set 11/15)? Reply YES or NO." },
      { w: "agent", t: "she signed!" },
      { w: "us", t: "Great! What day did you meet with Laura Palmer? Your best guess is fine." },
    ],
    reply: "thursday",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-19",
      signed: true,
      signed_date: "2026-11-19",
      min_confidence: 0.75,
    },
  },
  {
    id: "28",
    name: "Confirming offered scheduled date ('yep')",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Brian Cole",
    appt_set: "2026-11-18",
    appt_date: "2026-11-21",
    conversation: [
      { w: "us", t: "Hi Alex, did you meet with Brian Cole on 11/21? Reply YES or NO." },
      { w: "agent", t: "went well" },
      {
        w: "us",
        t: 'Great! What day did you meet with Brian Cole? It was scheduled for 11/21 — reply YES if that\'s right, or the actual day.',
      },
    ],
    reply: "yep",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-21",
      min_confidence: 0.75,
    },
  },
  {
    id: "29",
    name: "Simple YES to 'did you meet on 11/23? Reply YES or NO.'",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Brian Cole",
    appt_set: "2026-11-18",
    appt_date: "2026-11-23",
    conversation: [
      { w: "us", t: "Hi Alex, did you meet with Brian Cole on 11/23? Reply YES or NO." },
    ],
    reply: "Yes",
    expect: {
      outcome: "met",
      appt_met_date: "2026-11-23",
      min_confidence: 0.75,
    },
  },
  {
    id: "30",
    name: "Simple NO to 'did you meet? Reply YES or NO.' -> not_met",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Susan Steg",
    appt_set: "2026-11-20",
    appt_date: "2026-11-24",
    conversation: [
      { w: "us", t: "Hi Alex, did you meet with Susan Steg on 11/24? Reply YES or NO." },
    ],
    reply: "No",
    expect: {
      outcome: "not_met",
      has_clarifying_question: false,
    },
  },
  {
    id: "31",
    name: "Bare weekday after NO follow-up -> rescheduled",
    today: { date: "2026-11-24", weekday: "Tuesday" },
    client: "Susan Steg",
    appt_set: "2026-11-20",
    appt_date: "2026-11-24",
    conversation: [
      { w: "us", t: "Hi Alex, did you meet with Susan Steg on 11/24? Reply YES or NO." },
      { w: "agent", t: "No" },
      {
        w: "us",
        t: 'Got it — what happened with Susan Steg? Reply with the new date if rescheduled, "no show", or "lost".',
      },
    ],
    reply: "Friday",
    expect: {
      outcome: "rescheduled",
      reschedule_date: "2026-11-27",
      min_confidence: 0.75,
    },
  },
];

export function evaluateTestCase(
  tc: ReplyTestCase,
  parsed: ParsedReply,
): { passed: boolean; failures: string[] } {
  const failures: string[] = [];
  const ex = tc.expect;

  if (ex.outcome !== undefined) {
    const allowed = Array.isArray(ex.outcome) ? ex.outcome : [ex.outcome];
    if (!allowed.includes(parsed.outcome)) {
      failures.push(`outcome: expected ${allowed.join("|")}, got ${parsed.outcome}`);
    }
  }
  if (ex.appt_met_date !== undefined && parsed.appt_met_date !== ex.appt_met_date) {
    failures.push(`appt_met_date: expected ${ex.appt_met_date}, got ${parsed.appt_met_date}`);
  }
  if (ex.signed !== undefined && parsed.signed !== ex.signed) {
    failures.push(`signed: expected ${String(ex.signed)}, got ${String(parsed.signed)}`);
  }
  if (ex.signed_date !== undefined && parsed.signed_date !== ex.signed_date) {
    failures.push(`signed_date: expected ${ex.signed_date}, got ${parsed.signed_date}`);
  }
  if (ex.agreement_type !== undefined && parsed.agreement_type !== ex.agreement_type) {
    failures.push(`agreement_type: expected ${ex.agreement_type}, got ${parsed.agreement_type}`);
  }
  if (ex.reschedule_date !== undefined && parsed.reschedule_date !== ex.reschedule_date) {
    failures.push(`reschedule_date: expected ${ex.reschedule_date}, got ${parsed.reschedule_date}`);
  }
  if (ex.other_client_mentioned_not_null && !parsed.other_client_mentioned) {
    failures.push("other_client_mentioned: expected non-null");
  }
  if (ex.has_answer === true && !parsed.answer) {
    failures.push("answer: expected non-null");
  }
  if (ex.min_confidence !== undefined && parsed.confidence < ex.min_confidence) {
    failures.push(`confidence: expected >= ${ex.min_confidence}, got ${parsed.confidence}`);
  }
  if (ex.max_confidence !== undefined && parsed.confidence > ex.max_confidence) {
    failures.push(`confidence: expected <= ${ex.max_confidence}, got ${parsed.confidence}`);
  }
  if (ex.has_clarifying_question === true && !parsed.clarifying_question) {
    failures.push("clarifying_question: expected non-null");
  }
  if (ex.has_clarifying_question === false && parsed.clarifying_question) {
    failures.push(`clarifying_question: expected null, got "${parsed.clarifying_question}"`);
  }

  return { passed: failures.length === 0, failures };
}
