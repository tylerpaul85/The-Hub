import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { provenTeamEmail } from "@/lib/agent-identity";

export interface AgentSyncResponse {
  token: string;
  account: {
    id: string;
    email: string;
    full_name: string;
    phone: string | null;
    office_location: string | null;
    office_phone: string | null;
    created_at: string;
  };
}

/**
 * Gives an agent who signed in with Google a 30-day Agent Tools session,
 * creating their account the first time. No admin approval is needed.
 *
 * The email always comes from the verified login, never from the request. This
 * function takes no input on purpose: an email sent by the browser proves nothing.
 */
export const syncAgentSessionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AgentSyncResponse> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sb = supabaseAdmin as any;

    const { data: found, error: userErr } = await supabaseAdmin.auth.admin.getUserById(
      context.userId,
    );
    const cleanEmail = userErr ? null : provenTeamEmail(context.claims, found.user);
    if (!cleanEmail) {
      throw new Error("Sign in with your team Google account to use Agent Tools.");
    }
    const meta = found.user?.user_metadata ?? {};

    // ilike because older accounts may have capitals; _ and % are escaped so
    // one address can never match another.
    const { data: existing, error: findErr } = await sb
      .from("seller_proceeds_accounts")
      .select("*")
      .ilike("email", cleanEmail.replace(/[\\%_]/g, "\\$&"))
      .maybeSingle();
    if (findErr) {
      console.error("[syncAgentSessionFn] Error finding seller_proceeds_account:", findErr);
      throw new Error("Couldn't open your agent account. Please try again.");
    }
    let acc = existing;

    if (!acc) {
      const derivedName =
        (meta.full_name || meta.name || [meta.first_name, meta.last_name].filter(Boolean).join(" "))
          .toString()
          .trim() ||
        cleanEmail
          .split("@")[0]
          .split(".")
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(" ");

      const { data: newAcc, error: createErr } = await sb
        .from("seller_proceeds_accounts")
        .insert({
          email: cleanEmail,
          full_name: derivedName || "MSREG Agent",
          phone: meta.phone?.toString().trim() || null,
          password_hash: "$2a$06$googleOAuthPlaceholderPasswordHashNotUsedDirectly",
        })
        .select()
        .single();

      if (createErr) {
        console.error("[syncAgentSessionFn] Error creating seller_proceeds_account:", createErr);
        throw new Error(createErr.message || "Failed to create agent account");
      }
      acc = newAcc;
    }

    // Create a 30-day session token
    const { data: sess, error: sessErr } = await sb
      .from("seller_sessions")
      .insert({ account_id: acc.id })
      .select()
      .single();

    if (sessErr) {
      console.error("[syncAgentSessionFn] Error creating seller_session:", sessErr);
      throw new Error(sessErr.message || "Failed to create agent session");
    }

    return {
      token: sess.token,
      account: {
        id: acc.id,
        email: acc.email,
        full_name: acc.full_name,
        phone: acc.phone,
        office_location: acc.office_location,
        office_phone: acc.office_phone,
        created_at: acc.created_at,
      },
    };
  });
