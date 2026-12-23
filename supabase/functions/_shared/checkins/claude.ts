import { SYSTEM_PROMPT } from "./prompt.ts";
import type { ConversationLine, ParsedReply, ReplyOutcome } from "./types.ts";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";

const VALID_OUTCOMES = new Set<ReplyOutcome>([
  "met",
  "not_met",
  "no_show",
  "rescheduled",
  "cancelled",
  "skip",
  "question",
  "not_mine",
  "unclear",
]);

const VALID_AGREEMENT_TYPES = new Set(["buyer_agreement", "listing_agreement"]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const REPLY_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "outcome",
    "appt_met_date",
    "signed",
    "signed_date",
    "agreement_type",
    "reschedule_date",
    "next_step",
    "next_step_date",
    "other_client_mentioned",
    "answer",
    "confidence",
    "clarifying_question",
  ],
  properties: {
    outcome: {
      type: "string",
      enum: [
        "met",
        "not_met",
        "no_show",
        "rescheduled",
        "cancelled",
        "skip",
        "question",
        "not_mine",
        "unclear",
      ],
    },
    appt_met_date: { type: ["string", "null"] },
    signed: { type: ["boolean", "null"] },
    signed_date: { type: ["string", "null"] },
    agreement_type: {
      anyOf: [
        { type: "string", enum: ["buyer_agreement", "listing_agreement"] },
        { type: "null" },
      ],
    },
    reschedule_date: { type: ["string", "null"] },
    next_step: { type: ["string", "null"] },
    next_step_date: { type: ["string", "null"] },
    other_client_mentioned: { type: ["string", "null"] },
    answer: { type: ["string", "null"] },
    confidence: { type: "number" },
    clarifying_question: { type: ["string", "null"] },
  },
};

function validateIsoDateOrNull(val: unknown, field: string): string | null {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val !== "string" || !ISO_DATE_RE.test(val)) {
    throw new Error(`Invalid date in ${field}: ${String(val)}`);
  }
  return val;
}

function validateStringOrNull(val: unknown): string | null {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val !== "string") return String(val);
  return val;
}

export function validateParsedReply(raw: unknown): ParsedReply {
  if (!raw || typeof raw !== "object") {
    throw new Error("AI reply reader returned non-object payload");
  }
  const obj = raw as Record<string, unknown>;

  if (typeof obj.outcome !== "string" || !VALID_OUTCOMES.has(obj.outcome as ReplyOutcome)) {
    throw new Error(`Invalid outcome: ${String(obj.outcome)}`);
  }

  let signed: boolean | null = null;
  if (obj.signed === true || obj.signed === false) {
    signed = obj.signed;
  } else if (obj.signed !== null && obj.signed !== undefined) {
    throw new Error(`Invalid signed value: ${String(obj.signed)}`);
  }

  let agreementType: "buyer_agreement" | "listing_agreement" | null = null;
  if (obj.agreement_type !== null && obj.agreement_type !== undefined && obj.agreement_type !== "") {
    if (
      typeof obj.agreement_type !== "string" ||
      !VALID_AGREEMENT_TYPES.has(obj.agreement_type)
    ) {
      throw new Error(`Invalid agreement_type: ${String(obj.agreement_type)}`);
    }
    agreementType = obj.agreement_type as "buyer_agreement" | "listing_agreement";
  }

  const confidence = Number(obj.confidence);
  if (Number.isNaN(confidence) || confidence < 0 || confidence > 1) {
    throw new Error(`Invalid confidence: ${String(obj.confidence)}`);
  }

  return {
    outcome: obj.outcome as ReplyOutcome,
    appt_met_date: validateIsoDateOrNull(obj.appt_met_date, "appt_met_date"),
    signed,
    signed_date: validateIsoDateOrNull(obj.signed_date, "signed_date"),
    agreement_type: agreementType,
    reschedule_date: validateIsoDateOrNull(obj.reschedule_date, "reschedule_date"),
    next_step: validateStringOrNull(obj.next_step),
    next_step_date: validateIsoDateOrNull(obj.next_step_date, "next_step_date"),
    other_client_mentioned: validateStringOrNull(obj.other_client_mentioned),
    answer: validateStringOrNull(obj.answer),
    confidence,
    clarifying_question: validateStringOrNull(obj.clarifying_question),
  };
}

function parseJsonDefensively(text: string): unknown {
  const trimmed = text.trim();
  // Strip optional ```json ... ``` markdown fences
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    // Fallback: extract first {...} JSON object block
    const start = unfenced.indexOf("{");
    const end = unfenced.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1));
    }
    throw new Error(`Anthropic returned non-JSON text: ${trimmed.slice(0, 160)}`);
  }
}

/**
 * Replaces readReplyWithGrok using the Anthropic Messages API with native
 * Structured Outputs (output_config.format = json_schema) + strict field validation.
 * Keeps SYSTEM_PROMPT and user message format identical to original-worker.js.
 */
export async function readReplyWithClaude(
  model: string,
  params: {
    today: { date: string; weekday: string };
    client: string;
    appt_set: string;
    appt_date: string;
    appt_type?: string;
    lead_source?: string;
    history?: ConversationLine[];
    reply: string;
  },
): Promise<ParsedReply> {
  const apiKey = (Deno.env.get("ANTHROPIC_API_KEY") || "").trim();
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not configured");

  let user = `today: ${params.today.date} (${params.today.weekday})
client: ${params.client}
appt_set: ${params.appt_set}
appt_date: ${params.appt_date}`;
  if (params.appt_type) user += `\nappt_type: ${params.appt_type}`;
  if (params.lead_source) user += `\nlead_source: ${params.lead_source}`;
  if (params.history && params.history.length) {
    user += `\nconversation:\n${params.history
      .map((h) => `${h.w === "us" ? "US" : "AGENT"}: ${h.t}`)
      .join("\n")}`;
  }
  user += `\nreply: ${params.reply}`;

  const resolvedModel = model || "claude-sonnet-5-5";
  const supportsTemperature = !/claude-[a-z]+-5(?:[.-]|$)/i.test(resolvedModel);

  const buildPayload = (includeTemp: boolean) => ({
    model: resolvedModel,
    ...(includeTemp ? { temperature: 0 } : {}),
    max_tokens: 600,
    system: SYSTEM_PROMPT,
    output_config: {
      format: {
        type: "json_schema",
        schema: REPLY_JSON_SCHEMA,
      },
    },
    messages: [{ role: "user", content: user }],
  });

  const headers = {
    "x-api-key": apiKey,
    "anthropic-version": ANTHROPIC_VERSION,
    "Content-Type": "application/json",
  };

  let res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers,
    body: JSON.stringify(buildPayload(supportsTemperature)),
  });

  if (!res.ok && supportsTemperature) {
    const errText = await res.text().catch(() => "");
    if (errText.includes("temperature")) {
      res = await fetch(ANTHROPIC_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(buildPayload(false)),
      });
    } else {
      throw new Error(`Anthropic HTTP ${res.status}: ${errText.slice(0, 240)}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Anthropic HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
  };

  const textBlock = (data.content || []).find((b) => b.type === "text" && b.text);
  if (!textBlock || !textBlock.text) {
    throw new Error("Anthropic response missing text block");
  }

  return validateParsedReply(parseJsonDefensively(textBlock.text));
}
