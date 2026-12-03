import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { constantTimeEqual } from "./dates.ts";

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
  });
}

export interface AuthResult {
  ok: true;
  actor: "admin" | "service" | "cron";
  userId: string | null;
}

export interface AuthFailure {
  ok: false;
  response: Response;
}

export async function requireAdminOrCron(
  req: Request,
  supabase: SupabaseClient,
  opts: { allowCron?: boolean } = {},
): Promise<AuthResult | AuthFailure> {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const cronSecret = Deno.env.get("CHECKIN_CRON_SECRET") || "";

  // 1. Optional cron secret header (for pg_cron -> pg_net)
  if (opts.allowCron && cronSecret) {
    const provided = req.headers.get("x-cron-secret") || "";
    if (provided && constantTimeEqual(provided, cronSecret)) {
      return { ok: true, actor: "cron", userId: null };
    }
  }

  // 2. Bearer token: either service_role key OR authenticated hub admin JWT
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      response: jsonResponse({ error: "Unauthorized: missing Bearer token" }, 401),
    };
  }

  const token = authHeader.slice(7).trim();
  if (serviceKey && constantTimeEqual(token, serviceKey)) {
    return { ok: true, actor: "service", userId: null };
  }

  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser(token);
  if (userErr || !user) {
    return {
      ok: false,
      response: jsonResponse({ error: "Unauthorized: invalid session" }, 401),
    };
  }

  const { data: roles, error: roleErr } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);

  if (roleErr) {
    return {
      ok: false,
      response: jsonResponse({ error: "Failed to verify admin role" }, 500),
    };
  }

  const isAdmin = (roles ?? []).some((r: { role: string }) => r.role === "admin");
  if (!isAdmin) {
    return {
      ok: false,
      response: jsonResponse({ error: "Forbidden: admin role required" }, 403),
    };
  }

  return { ok: true, actor: "admin", userId: user.id };
}
