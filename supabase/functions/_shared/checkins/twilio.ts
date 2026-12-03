import { constantTimeEqual } from "./dates.ts";

export const RESERVED_KEYWORDS = new Set([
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
  "support",
]);

const enc = new TextEncoder();

export async function sendSms(
  to: string,
  body: string,
): Promise<{ sid: string | null }> {
  const sid = (Deno.env.get("TWILIO_ACCOUNT_SID") || "").trim();
  const token = (Deno.env.get("TWILIO_AUTH_TOKEN") || "").trim();
  const msSid = (Deno.env.get("TWILIO_MESSAGING_SERVICE_SID") || "").trim();

  if (!sid || !token || !msSid) {
    throw new Error("Twilio sending is not configured yet");
  }

  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: to,
        MessagingServiceSid: msSid,
        Body: body,
      }),
    },
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Twilio HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await res.json().catch(() => ({}))) as { sid?: string };
  return { sid: data.sid || null };
}

/**
 * Computes canonical HTTPS webhook URL for Twilio signature validation behind
 * Supabase's edge gateway (where req.url may arrive as http:// or internal host).
 */
export function resolveTwilioWebhookUrl(req: Request, functionSlug: string): string {
  const override = (Deno.env.get("TWILIO_WEBHOOK_URL") || "").trim();
  const parsedReq = new URL(req.url);
  if (override) {
    return `${override}${parsedReq.search}`;
  }
  const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
  if (supabaseUrl) {
    return `${supabaseUrl}/functions/v1/${functionSlug}${parsedReq.search}`;
  }
  return req.url.replace(/^http:\/\//i, "https://");
}

export async function validTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string,
): Promise<boolean> {
  if (!authToken || !signature) return false;
  const data =
    url +
    Object.keys(params)
      .sort()
      .map((k) => k + params[k])
      .join("");
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  let bin = "";
  for (const b of mac) bin += String.fromCharCode(b);
  return constantTimeEqual(btoa(bin), signature);
}

export function escapeXml(s: string): string {
  return String(s).replace(/[<>&'"]/g, (c) => {
    const map: Record<string, string> = {
      "<": "&lt;",
      ">": "&gt;",
      "&": "&amp;",
      "'": "&apos;",
      '"': "&quot;",
    };
    return map[c] || c;
  });
}

export function twiml(message: string | null): Response {
  const inner = message ? `<Message>${escapeXml(message)}</Message>` : "";
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, {
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });
}
