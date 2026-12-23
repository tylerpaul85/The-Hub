import {
  Bot,
  BookOpen,
  Boxes,
  Calculator,
  Calendar,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  CircleAlert,
  ClipboardCheck,
  ClipboardList,
  DoorOpen,
  FlaskConical,
  History,
  House,
  Images,
  Inbox,
  LayoutList,
  Mail,
  MessageSquare,
  Megaphone,
  PartyPopper,
  Send,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Store,
  Target,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";

/**
 * The one list of staff destinations. The sidebar, the phone tab bar, search
 * and page titles all read from here, so a page can't be missing from one of
 * them or have a different name in another.
 */
export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Extra words people might search for */
  keywords?: string;
  access?: "admin" | "marketing" | "experiments";
  /** Reachable from search only */
  searchOnly?: boolean;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
  /** Closed until opened, or until the current page is inside it */
  startsClosed?: boolean;
}

export const PRIMARY_NAV: NavItem[] = [
  { to: "/dashboard", label: "Today", icon: LayoutList, keywords: "home dashboard console queue" },
  { to: "/tasks", label: "Tasks", icon: ClipboardCheck, keywords: "projects to-do" },
  { to: "/requests", label: "Requests", icon: Inbox, keywords: "marketing inbox graphics flyers" },
];

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "agents",
    label: "Agent support",
    items: [
      { to: "/inventory", label: "Closing gifts", icon: Boxes, keywords: "shirts inventory stock" },
      { to: "/admin/referrals", label: "Referrals", icon: Send, keywords: "outbound client care" },
      {
        to: "/duty-calendar",
        label: "Duty calendar",
        icon: CalendarDays,
        keywords: "phone floor shifts",
      },
      { to: "/duty-agents", label: "Duty agents", icon: Users, keywords: "roster rotation" },
      {
        to: "/my-availability",
        label: "My time off",
        icon: CalendarClock,
        keywords: "availability blackout",
        searchOnly: true,
      },
      {
        to: "/admin-net-sheets",
        label: "Net sheets",
        icon: Calculator,
        keywords: "seller proceeds",
        access: "admin",
      },
      {
        to: "/open-houses",
        label: "Open houses",
        icon: DoorOpen,
        keywords: "kiosk sign-in placard",
        searchOnly: true,
      },
    ],
  },
  {
    id: "marketing",
    label: "Marketing",
    items: [
      {
        to: "/calendar",
        label: "Content calendar",
        icon: Calendar,
        keywords: "posts social schedule",
        access: "marketing",
      },
      {
        to: "/videos",
        label: "Videos",
        icon: Video,
        keywords: "pipeline filming editing",
        access: "marketing",
      },
      {
        to: "/listings",
        label: "Listings",
        icon: House,
        keywords: "active under contract sold photos",
      },
      {
        to: "/toolbox",
        label: "Agent toolbox",
        icon: Images,
        keywords: "brand assets logos headshots materials",
      },
      { to: "/signatures", label: "Email signatures", icon: Mail, keywords: "gmail" },
      { to: "/special-events", label: "Events", icon: PartyPopper, keywords: "rsvp special team" },
      {
        to: "/catalog-ads",
        label: "Catalog ads",
        icon: Megaphone,
        keywords: "meta feed ruuster",
        access: "marketing",
      },
      {
        to: "/meta-social",
        label: "Social analytics",
        icon: Share2,
        keywords: "facebook instagram meta",
        access: "marketing",
        searchOnly: true,
      },
    ],
  },
  {
    id: "eos",
    label: "EOS",
    startsClosed: true,
    items: [
      { to: "/eos/l10", label: "L10 meetings", icon: ClipboardList, keywords: "weekly" },
      { to: "/eos/rocks", label: "Rocks", icon: Target, keywords: "quarterly goals" },
      { to: "/eos/issues", label: "Issues", icon: CircleAlert, keywords: "ids" },
      { to: "/eos/scorecard", label: "Scorecard", icon: ChartColumn, keywords: "metrics numbers" },
      { to: "/processes", label: "Processes", icon: BookOpen, keywords: "sop internal how to" },
    ],
  },
  {
    id: "admin",
    label: "Admin",
    startsClosed: true,
    items: [
      {
        to: "/admin/checkins",
        label: "Appointment check-ins",
        icon: MessageSquare,
        keywords: "sms texting sisu",
        access: "admin",
      },
      {
        to: "/admin/playbooks",
        label: "Playbooks",
        icon: BookOpen,
        keywords: "courses training quizzes",
        access: "admin",
      },
      {
        to: "/vendors",
        label: "Vendors",
        icon: Store,
        keywords: "directory contractors",
        access: "admin",
      },
      {
        to: "/admin/swag-credits",
        label: "Swag credits",
        icon: ShoppingBag,
        keywords: "shopify gift cards store",
        access: "admin",
      },
      {
        to: "/users",
        label: "Team and roles",
        icon: Users,
        keywords: "permissions invite approve",
        access: "admin",
      },
      {
        to: "/audit-log",
        label: "Activity log",
        icon: ShieldCheck,
        keywords: "audit history security",
        access: "admin",
      },
      {
        to: "/admin/assistant",
        label: "FUB assistant",
        icon: Bot,
        keywords: "ai follow up boss scripts",
        access: "admin",
        searchOnly: true,
      },
      {
        to: "/admin/audit",
        label: "Agent audit",
        icon: History,
        keywords: "fub compliance grading",
        access: "admin",
        searchOnly: true,
      },
      {
        to: "/experiments",
        label: "Experiments",
        icon: FlaskConical,
        keywords: "lab tv dashboard staging",
        access: "experiments",
      },
    ],
  },
];

/** Routes a client-care-only account can open. The route guard and the menus share this list. */
export const CLIENT_CARE_ALLOWED_PREFIXES = [
  "/dashboard",
  "/special-events",
  "/tasks",
  "/requests",
  "/inventory",
  "/closing-gift",
  "/my-availability",
  "/duty-calendar",
];

export interface NavAccess {
  isAdmin: boolean;
  isMarketing: boolean;
  canSeeExperiments: boolean;
  isClientCareOnly: boolean;
}

export function canOpen(item: NavItem, access: NavAccess): boolean {
  if (access.isClientCareOnly) return CLIENT_CARE_ALLOWED_PREFIXES.includes(item.to);
  if (item.access === "admin") return access.isAdmin;
  if (item.access === "marketing") return access.isMarketing;
  if (item.access === "experiments") return access.canSeeExperiments;
  return true;
}

export function isOnPage(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(to + "/");
}

export function findNavItem(pathname: string): NavItem | undefined {
  return [...PRIMARY_NAV, ...NAV_GROUPS.flatMap((g) => g.items)].find((i) =>
    isOnPage(pathname, i.to),
  );
}
