import { format } from "date-fns";

/**
 * Formats a database date. A bare "2026-12-23" means that calendar day, but
 * `new Date()` reads it as midnight UTC, which shows as the 22nd in US time.
 */
export function formatDay(value: string | null | undefined, pattern = "MMM d"): string {
  if (!value) return "";
  const dayOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = dayOnly
    ? new Date(Number(dayOnly[1]), Number(dayOnly[2]) - 1, Number(dayOnly[3]))
    : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : format(date, pattern);
}

/**
 * Today as "2026-12-23" where the person is. `toISOString()` gives the UTC day,
 * which is already tomorrow by early evening in Missouri, so things due today
 * would show as overdue.
 */
export function todayKey(): string {
  return format(new Date(), "yyyy-MM-dd");
}
