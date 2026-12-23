import { addDays, format, startOfDay } from "date-fns";

export const PLATFORMS = ["YouTube", "Meta", "Mailchimp", "Blog"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_CHIP: Record<string, string> = {
  YouTube: "bg-danger-subtle text-danger border-danger-line",
  Meta: "bg-info-subtle text-info border-info-line",
  // Legacy keys for any historical chips still in flight
  "Meta PP": "bg-info-subtle text-info border-info-line",
  "Meta LOZ": "bg-plum-subtle text-plum border-plum-line",
  Mailchimp: "bg-warning-subtle text-warning border-warning-line",
  Blog: "bg-success-subtle text-success border-success-line",
};

export const BRANDS = ["LOZ", "PP", "AON", "MSREG ALL"] as const;
export type Brand = (typeof BRANDS)[number];

// String-keyed so any legacy values still render with a chip during transition.
export const BRAND_STYLES: Record<string, string> = {
  LOZ: "bg-info-subtle text-info border-info-line",
  PP: "bg-accent-subtle text-accent border-accent-line",
  "MSREG ALL": "bg-plum-subtle text-plum border-plum-line",
  AON: "bg-success-subtle text-success border-success-line",
  // Legacy fallbacks
  "MSREG LOZ": "bg-info-subtle text-info border-info-line",
  "MSREG PP": "bg-accent-subtle text-accent border-accent-line",
  MSREG: "bg-plum-subtle text-plum border-plum-line",
};

export const STATUSES = [
  "draft",
  "in_review",
  "needs_revision",
  "pending_re_approval",
  "approved",
  "scheduled",
  "published",
] as const;
export type Status = (typeof STATUSES)[number];

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  draft: "Draft",
  in_review: "In review",
  needs_revision: "Needs revision",
  pending_re_approval: "Pending re-approval",
  approved: "Approved",
  scheduled: "Scheduled",
  published: "Published",
};

export const STATUS_CLASS: Record<Status, string> = {
  draft: "bg-surface-2 text-text-secondary border-border",
  in_review: "bg-warning-subtle text-warning border-warning-line",
  needs_revision: "bg-danger-subtle text-danger border-danger-line",
  pending_re_approval: "bg-accent-subtle text-accent border-accent-line",
  approved: "bg-success-subtle text-success border-success-line",
  scheduled: "bg-info-subtle text-info border-info-line",
  published: "bg-plum-subtle text-plum border-plum-line",
};

export const PRIORITY_BORDER: Record<Priority, string> = {
  urgent: "border-l-[3px] border-l-danger",
  high: "border-l-[3px] border-l-warning",
  normal: "border-l-[3px] border-l-border",
  low: "border-l-[3px] border-l-border",
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: "Urgent",
  high: "High",
  normal: "Normal",
  low: "Low",
};

export interface ContentItem {
  id: string;
  title: string;
  caption: string | null;
  platforms: string[];
  status: Status;
  scheduled_at: string;
  link: string | null;
  priority: Priority;
  notes: string | null;
  thumbnail_url: string | null;
  image_urls: string[] | null;
  target_publish_date: string | null;
  revision_note: string | null;
  created_by: string | null;
  created_at: string;
  brand: Brand;
  canva_link: string | null;
  description: string | null;
  blog_content: string | null;
  blog_doc_link: string | null;
  youtube_thumbnail_url: string | null;
  youtube_video_title: string | null;
  email_subject_line: string | null;
  meta_media_link: string | null;
  meta_graphic_link?: string | null;
  meta_video_link?: string | null;
  meta_copy: string | null;
  meta_first_comment?: string | null;
  post_type: string;
  published_post_id?: string | null;
  published_post_url?: string | null;
  agent_notified_at?: string | null;
}

export const HOURS = Array.from({ length: 19 }, (_, i) => i + 5); // 5..23 (5 AM to 11 PM)
export const QUARTERS = [0, 15, 30, 45] as const;
export const SLOT_HEIGHT_PX = 14; // per 15-minute slot (compact)

export function snapTo15(date: Date): Date {
  const d = new Date(date);
  d.setMinutes(Math.round(d.getMinutes() / 15) * 15, 0, 0);
  return d;
}

export const VIDEO_STAGES = ["backlog", "idea", "scheduled", "ready_to_edit", "ready_to_post", "scheduled_post"] as const;
export type VideoStage = (typeof VIDEO_STAGES)[number];
export const VIDEO_STAGE_LABEL: Record<VideoStage, string> = {
  backlog: "Backlog",
  idea: "Ideas",
  scheduled: "Filming",
  ready_to_edit: "In editing",
  ready_to_post: "Ready to publish",
  scheduled_post: "Scheduled",
};

export function findRecommendedOpenDay(
  currentDate: Date,
  allItems: ContentItem[],
): { date: Date; count: number; label: string } {
  const safeDate = currentDate && !isNaN(new Date(currentDate).getTime()) ? new Date(currentDate) : new Date();
  const countsByDay = new Map<string, number>();
  for (const it of allItems ?? []) {
    if (it?.scheduled_at) {
      const d = new Date(it.scheduled_at);
      if (!isNaN(d.getTime())) {
        const k = format(startOfDay(d), "yyyy-MM-dd");
        countsByDay.set(k, (countsByDay.get(k) ?? 0) + 1);
      }
    }
  }

  let bestDate: Date | null = null;
  let minCount = Infinity;

  // Search forward up to 30 days starting from tomorrow
  for (let i = 1; i <= 30; i++) {
    const candidate = addDays(startOfDay(safeDate), i);
    const k = format(candidate, "yyyy-MM-dd");
    const count = countsByDay.get(k) ?? 0;
    if (count < 2) {
      bestDate = candidate;
      minCount = count;
      break;
    }
    if (count < minCount) {
      minCount = count;
      bestDate = candidate;
    }
  }

  const target = bestDate ?? addDays(startOfDay(safeDate), 1);
  const count = countsByDay.get(format(target, "yyyy-MM-dd")) ?? 0;
  const label = `${format(target, "EEE, MMM d")} (${count} post${count !== 1 ? "s" : ""})`;
  return { date: target, count, label };
}

export function isRepostContentItem(it: {
  title?: string | null;
  notes?: string | null;
  post_type?: string | null;
}): boolean {
  const title = (it.title ?? "").toLowerCase();
  const notes = (it.notes ?? "").toLowerCase();
  return (
    title.includes("30-day") ||
    title.includes("30 day") ||
    title.includes("60-day") ||
    title.includes("60 day") ||
    title.includes("90-day") ||
    title.includes("90 day") ||
    title.includes("120-day") ||
    title.includes("120 day") ||
    title.includes("repost") ||
    title.includes("[listing]") ||
    title.startsWith("listing:") ||
    notes.includes("auto-scheduled") ||
    notes.includes("repost")
  );
}
