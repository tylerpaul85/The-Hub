export const HOUR_MS = 3600 * 1000;

export function normalizePhone(raw: unknown): string | null {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export function normName(s: unknown): string {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function localParts(
  tzName: string,
  date: Date,
): { date: string; hour: number; minute: number } {
  const tz = tzName || "America/Chicago";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

export function zonedTime(tzName: string, isoDay: string, hour: number): Date {
  const [y, m, d] = isoDay.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour);
  const lp = localParts(tzName, new Date(guess));
  const [ly, lm, ld] = lp.date.split("-").map(Number);
  const offsetMs = Date.UTC(ly, lm - 1, ld, lp.hour, lp.minute) - guess;
  return new Date(guess - offsetMs);
}

export function eveningOf(tzName: string, eveningHour: number, isoDay: string): Date {
  return zonedTime(tzName, isoDay, Number(eveningHour || 18));
}

export function todayInfo(tzName: string): { date: string; weekday: string } {
  const tz = tzName || "America/Chicago";
  const now = new Date();
  return {
    date: localParts(tz, now).date,
    weekday: new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(now),
  };
}

export function addDays(isoDay: string, n: number): string {
  const [y, m, d] = isoDay.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / (24 * HOUR_MS),
  );
}

export function isoDate(sisuDate: string | null | undefined): string {
  if (!sisuDate) return "";
  const t = Date.parse(sisuDate);
  return Number.isNaN(t) ? String(sisuDate) : new Date(t).toISOString().slice(0, 10);
}

export function shortDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${Number(m[2])}/${Number(m[3])}` : String(iso || "");
}

export function isTestMode(allowedClientIds: string | null | undefined): boolean {
  return !String(allowedClientIds || "")
    .split(",")
    .map((s) => s.trim())
    .includes("*");
}

export function clientAllowed(
  allowedClientIds: string | null | undefined,
  clientId: string | number,
): boolean {
  const list = String(allowedClientIds || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.includes("*") || list.includes(String(clientId));
}

const enc = new TextEncoder();

export function constantTimeEqual(a: string, b: string): boolean {
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  if (x.byteLength !== y.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < x.byteLength; i++) {
    diff |= x[i] ^ y[i];
  }
  return diff === 0;
}
