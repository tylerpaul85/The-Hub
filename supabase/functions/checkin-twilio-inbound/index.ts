import { createClient } from "npm:@supabase/supabase-js@2";
import { normalizePhone } from "../_shared/checkins/dates.ts";
import { BRAND_SUFFIX } from "../_shared/checkins/messages.ts";
import { handleReply } from "../_shared/checkins/reply-handler.ts";
import {
  RESERVED_KEYWORDS,
  resolveTwilioWebhookUrl,
  twiml,
  validTwilioSignature,
} from "../_shared/checkins/twilio.ts";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const authToken = (Deno.env.get("TWILIO_AUTH_TOKEN") || "").trim();
  if (!authToken) {
    console.error("TWILIO_AUTH_TOKEN is not set; refusing inbound request");
    return new Response("Forbidden", { status: 403 });
  }

  const form = await req.formData();
  const params: Record<string, string> = {};
  for (const [k, v] of form.entries()) {
    params[k] = String(v);
  }

  const signature = req.headers.get("X-Twilio-Signature") || "";
  const canonicalUrl = resolveTwilioWebhookUrl(req, "checkin-twilio-inbound");
  const validCanonical = await validTwilioSignature(authToken, canonicalUrl, params, signature);
  const validRaw =
    !validCanonical && req.url !== canonicalUrl
      ? await validTwilioSignature(authToken, req.url, params, signature)
      : false;

  if (!validCanonical && !validRaw) {
    console.warn("Invalid Twilio signature", { canonicalUrl });
    return new Response("Forbidden", { status: 403 });
  }

  const phone = normalizePhone(params.From);
  const text = (params.Body || "").trim();
  if (!phone || !text) return twiml(null);

  // Reserved STOP/START/HELP keywords are handled by Twilio directly
  const lower = text.toLowerCase();
  if (RESERVED_KEYWORDS.has(lower)) {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (supabaseUrl && supabaseServiceKey) {
      const sb = createClient(supabaseUrl, supabaseServiceKey);
      if (["stop", "stopall", "unsubscribe", "cancel", "end", "quit"].includes(lower)) {
        await sb
          .from("checkin_agent_roster")
          .update({ opted_out_twilio: true, opted_out_at: new Date().toISOString() })
          .eq("personal_cell", phone);
      } else if (["start", "unstop", "join"].includes(lower)) {
        await sb
          .from("checkin_agent_roster")
          .update({ opted_out_twilio: false, opted_out_at: null })
          .eq("personal_cell", phone);
      }
    }
    return twiml(null);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !supabaseServiceKey) {
    console.error("Missing Supabase env vars in checkin-twilio-inbound");
    return new Response("Internal error", { status: 500 });
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const result = await handleReply(supabase, phone, text, { dryRun: false });
    const reply =
      result.reply && !result.reply.includes(BRAND_SUFFIX)
        ? `${result.reply} - ${BRAND_SUFFIX}`
        : result.reply;
    return twiml(reply);
  } catch (err) {
    console.error("checkin-twilio-inbound unhandled error", err);
    return new Response("Internal error", { status: 500 });
  }
});
