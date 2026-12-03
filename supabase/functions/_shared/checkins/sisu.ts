import type { SisuAgent, SisuClient } from "./types.ts";

export const SISU_BASE = "https://api.sisu.co/api";

function getSisuAuthHeader(): string {
  const raw = (Deno.env.get("SISU_API_KEY") || "").trim();
  if (!raw) throw new Error("SISU_API_KEY secret is not configured");
  return raw.toLowerCase().startsWith("basic ") ? raw : `Basic ${raw}`;
}

export async function sisuFetch<T = Record<string, unknown>>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${SISU_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: getSisuAuthHeader(),
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || (body.status_code !== undefined && Number(body.status_code) !== 0)) {
    throw new Error(
      `SISU ${path} HTTP ${res.status} status_code ${body.status_code ?? ""} ${body.status ?? ""}`.trim(),
    );
  }
  return body as T;
}

export async function getSisuClient(clientId: string | number): Promise<SisuClient> {
  const body = await sisuFetch<{ client: SisuClient }>(
    `/v1/client/edit-client/${encodeURIComponent(String(clientId))}`,
  );
  return body.client;
}

export async function getSisuAgents(teamId: number): Promise<Map<string, SisuAgent>> {
  const body = await sisuFetch<{ agents?: SisuAgent[] }>(
    `/v1/team/get-team-agents?team_id=${encodeURIComponent(String(teamId))}`,
  );
  const agents = body.agents || [];
  return new Map(agents.map((a) => [String(a.agent_id), a]));
}

export async function getSisuTeamClients(params: {
  teamId: number;
  adminAgentId: number;
  startDate: string;
  endDate: string;
}): Promise<SisuClient[]> {
  const rows: SisuClient[] = [];
  for (let page = 1; page <= 20; page++) {
    const body = await sisuFetch<{
      clients?: SisuClient[];
      pagination?: { has_next?: boolean };
    }>("/v2/team/get-team-clients", {
      method: "POST",
      body: JSON.stringify({
        team_id: Number(params.teamId),
        agent_id: Number(params.adminAgentId),
        filter: {
          client_filter: "all",
          per_page: 250,
          page,
          date_filters: {
            appt_set_dt: {
              start_date: params.startDate,
              end_date: params.endDate,
            },
          },
        },
      }),
    });
    rows.push(...(body.clients || []));
    if (!body.pagination || !body.pagination.has_next) break;
  }
  return rows;
}

/**
 * Faithfully ported from original-worker.js updateSisuClient:
 * NEVER overwrites a date field that already has a value in SISU.
 * Reads back the client after PUT to verify persistence.
 */
export async function updateSisuClient(
  clientId: string | number,
  updates: Partial<{ appt_dt: string; signed_dt: string }>,
): Promise<{
  written?: Record<string, string>;
  skipped?: Record<string, string>;
  verified?: boolean;
  has_signed?: boolean;
  error?: string;
}> {
  try {
    const current = await getSisuClient(clientId);
    const write: Record<string, string> = {};
    const skipped: Record<string, string> = {};

    for (const [field, value] of Object.entries(updates)) {
      if (!value) continue;
      const existing = (current as Record<string, unknown>)[field];
      if (existing) skipped[field] = String(existing);
      else write[field] = value;
    }

    if (Object.keys(write).length === 0) {
      return { written: {}, skipped, has_signed: Boolean(current.signed_dt) };
    }

    await sisuFetch(`/v1/client/edit-client/${encodeURIComponent(String(clientId))}`, {
      method: "PUT",
      body: JSON.stringify({
        first_name: current.first_name,
        last_name: current.last_name,
        type_id: current.type_id,
        ...write,
      }),
    });

    const after = await getSisuClient(clientId);
    return {
      written: write,
      skipped,
      verified: Object.keys(write).every((f) => Boolean((after as Record<string, unknown>)[f])),
      has_signed: Boolean(after.signed_dt),
    };
  } catch (err) {
    console.error("sisu update failed", String(err));
    return { error: String(err) };
  }
}
