import { todayKey } from "@/lib/dates";

export const EVENT_TYPES = [
  "Open House",
  "Broker Tour",
  "Client Appreciation",
  "Team Meeting",
  "Homebuyer Seminar",
  "Community Sponsorship",
  "Holiday Party",
  "Other",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_TYPE_CLASS: Record<EventType, string> = {
  "Open House": "bg-success-subtle text-success border-success-line",
  "Broker Tour": "bg-info-subtle text-info border-info-line",
  "Client Appreciation": "bg-plum-subtle text-plum border-plum-line",
  "Team Meeting": "bg-surface-3 text-text-primary border-border",
  "Homebuyer Seminar": "bg-warning-subtle text-warning border-warning-line",
  "Community Sponsorship": "bg-accent-subtle text-accent border-accent-line",
  "Holiday Party": "bg-danger-subtle text-danger border-danger-line",
  Other: "bg-muted text-muted-foreground border-border",
};

export const NEEDS_LISTING: EventType[] = ["Open House", "Broker Tour"];

export const DEFAULT_CHECKLIST = [
  "Venue booked",
  "Invites sent",
  "Signage ordered",
  "Refreshments confirmed",
  "Social graphics ready",
  "Photographer scheduled",
  "Follow up email drafted",
];

export type SlotType = "Save the Date" | "Promotion" | "Reminder" | "Day Of" | "Recap";

export const SUGGESTION_OFFSETS: { type: SlotType; days: number }[] = [
  { type: "Save the Date", days: -14 },
  { type: "Promotion", days: -7 },
  { type: "Reminder", days: -1 },
  { type: "Day Of", days: 0 },
  { type: "Recap", days: 2 },
];

export type EventRow = {
  id: string;
  name: string;
  type: EventType;
  event_date: string;
  event_time: string | null;
  location: string | null;
  hosts: string[];
  headcount: number | null;
  budget: number | null;
  notes: string | null;
  linked_listing: string | null;
  created_by: string | null;
  created_at: string;
};

export type ChecklistItem = {
  id: string;
  event_id: string;
  label: string;
  completed: boolean;
  completed_by: string | null;
  completed_at: string | null;
  sort_order: number;
};

export type Suggestion = {
  id: string;
  event_id: string;
  slot_type: SlotType;
  suggested_date: string;
  status: "pending" | "approved" | "dismissed";
  content_id: string | null;
};

export function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function todayStr(): string {
  return todayKey();
}
