import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { CheckinSettings, FubApptIndex, FubApptMatch } from "./types.ts";
import { addDays, daysBetween, localParts, normName } from "./dates.ts";

interface CachedFubAppts {
  at: number;
  index: FubApptIndex;
}

/**
 * Faithfully ported from original-worker.js getFubAppointments:
 * - Enabled automatically when FUB_API_KEY (or FUB) is set
 * - Caches in checkin_reports ('fub_appts_cache') for 55m during daytime, frozen after evening_hour
 * - Gracefully falls back to cached index or {} if FUB_API_KEY is missing or FUB errors
 */
export async function getFubAppointments(
  supabase: SupabaseClient,
  settings: CheckinSettings,
  local: { date: string; hour: number; minute: number },
): Promise<{ index: FubApptIndex; enabled: boolean }> {
  const fubApiKey = (Deno.env.get("FUB_API_KEY") || Deno.env.get("FUB") || "").trim();

  const { data: cacheRow } = await supabase
    .from("checkin_reports")
    .select("data")
    .eq("report_key", "fub_appts_cache")
    .maybeSingle();

  const cached = (cacheRow?.data as CachedFubAppts | null) || null;
  const evening = local.hour >= Number(settings.evening_hour || 18);

  if (!fubApiKey) {
    return { index: cached?.index || {}, enabled: false };
  }

  // Respect 2-day max cache validity (same TTL as original KV cache:fub_appts)
  const cacheFresh =
    cached &&
    typeof cached.at === "number" &&
    Date.now() - cached.at < 2 * 24 * 3600 * 1000 &&
    (evening || Date.now() - cached.at < 55 * 60 * 1000);

  if (cacheFresh && cached?.index) {
    return { index: cached.index, enabled: true };
  }

  try {
    const auth = `Basic ${btoa(`${fubApiKey}:`)}`;
    const start = addDays(local.date, -Number(settings.checkin_max_age_days || 60) - 7);
    const end = addDays(local.date, 120);
    const index: FubApptIndex = {};

    for (let offset = 0, page = 0; page < 15; page++, offset += 100) {
      const res = await fetch(
        `https://api.followupboss.com/v1/appointments?start=${start}&end=${end}&limit=100&offset=${offset}`,
        {
          headers: {
            Authorization: auth,
            "X-System": "MSREG-Hub-Checkins",
          },
        },
      );
      if (!res.ok) throw new Error(`FUB HTTP ${res.status}`);
      const body = (await res.json()) as {
        appointments?: Array<{
          start?: string;
          type?: string;
          created?: string;
          invitees?: Array<{ personId?: number; email?: string; name?: string }>;
        }>;
      };

      for (const a of body.appointments || []) {
        if (!a.start) continue;
        const entry = {
          date: localParts(settings.tz_name, new Date(a.start)).date,
          type: a.type || "",
          created: String(a.created || "").slice(0, 10),
        };
        for (const inv of a.invitees || []) {
          if (!inv.personId) continue;
          if (inv.email) {
            const key = `e:${String(inv.email).trim().toLowerCase()}`;
            (index[key] ||= []).push(entry);
          }
          if (inv.name) {
            const key = `n:${normName(inv.name)}`;
            (index[key] ||= []).push(entry);
          }
        }
      }

      if ((body.appointments || []).length < 100) break;
    }

    await supabase.from("checkin_reports").upsert(
      {
        report_key: "fub_appts_cache",
        data: { at: Date.now(), index },
      },
      { onConflict: "report_key" },
    );

    return { index, enabled: true };
  } catch (err) {
    console.error("FUB appointments failed", String(err));
    return { index: cached?.index || {}, enabled: true };
  }
}

export function matchFubAppointment(
  index: FubApptIndex,
  email: string | null | undefined,
  name: string,
  apptSet: string,
): FubApptMatch | null {
  const tryKey = (key: string, by: string): FubApptMatch | null => {
    const hits = (index[key] || [])
      .filter((a) => a.date >= addDays(apptSet, -1))
      .sort((x, y) => (x.date < y.date ? -1 : 1));
    if (!hits.length) return null;
    const sameBooking = hits.find(
      (a) => a.created && Math.abs(daysBetween(a.created, apptSet)) <= 3,
    );
    const chosen = sameBooking || hits[0];
    return {
      ...chosen,
      by: sameBooking ? by : `${by}, booked later`,
    };
  };

  return (
    (email && tryKey(`e:${String(email).trim().toLowerCase()}`, "email")) ||
    (name && tryKey(`n:${normName(name)}`, "name")) ||
    null
  );
}
