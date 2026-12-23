import {
  DoorOpen,
  Store,
  CalendarDays,
  CalendarClock,
  Send,
  Images,
  Gift,
  Calculator,
  Signpost,
  ShoppingBag,
  BarChart3,
  ClipboardCheck,
  BookOpen,
  type LucideIcon,
} from "lucide-react";

export interface HubCardDefinition {
  id: string;
  title: string;
  subtitle: string;
  category: "listings" | "clients" | "requests";
  defaultBadge: string;
  actionLabel: string;
  icon: LucideIcon;
  to?: string;
  href?: string;
}

export const DEFAULT_HUB_CARDS: HubCardDefinition[] = [
  {
    id: "playbooks-courses",
    title: "Courses and playbooks",
    subtitle: "Training courses, quizzes and answers from Ask AI",
    category: "requests",
    defaultBadge: "Training & AI",
    actionLabel: "Open Academy",
    icon: BookOpen,
    to: "/playbooks",
  },
  {
    id: "market-stats",
    title: "Market stats",
    subtitle: "Monthly MLS numbers and graphics ready to post",
    category: "listings",
    defaultBadge: "Monthly MLS",
    actionLabel: "View Market Stats",
    icon: BarChart3,
    to: "/market-stats",
  },
  {
    id: "open-houses",
    title: "Open houses",
    subtitle: "Sign-in kiosk, printable placards and lead follow-up",
    category: "listings",
    defaultBadge: "Check-in Kiosk",
    actionLabel: "Launch Kiosk",
    icon: DoorOpen,
    to: "/open-house-management",
  },
  {
    id: "transaction-management",
    title: "Transaction management",
    subtitle: "Escrow milestones, checklists and TC contacts",
    category: "listings",
    defaultBadge: "Escrow & TC",
    actionLabel: "Launch Hub",
    icon: ClipboardCheck,
    href: "https://transactionmanagementhub.netlify.app",
  },
  {
    id: "vendor-guide",
    title: "Vendor guide",
    subtitle: "Local contractors we trust, with a printable list",
    category: "clients",
    defaultBadge: "Directory",
    actionLabel: "View Directory",
    icon: Store,
    to: "/vendor-guide",
  },
  {
    id: "special-events",
    title: "Events",
    subtitle: "See what's coming up and RSVP",
    category: "requests",
    defaultBadge: "RSVP Calendar",
    actionLabel: "View Events",
    icon: CalendarDays,
    to: "/agent-toolbox?tab=events",
  },
  {
    id: "duty-availability",
    title: "Duty day time off",
    subtitle: "Tell us the days you can't take duty",
    category: "requests",
    defaultBadge: "January Scheduling",
    actionLabel: "Request Off",
    icon: CalendarClock,
    to: "/availability",
  },
  {
    id: "marketing-request",
    title: "Marketing request",
    subtitle: "Ask for graphics, flyers or video edits",
    category: "requests",
    defaultBadge: "Production Desk",
    actionLabel: "Submit Request",
    icon: Send,
    to: "/request",
  },
  {
    id: "marketing-materials",
    title: "Marketing materials",
    subtitle: "Listing flyers, social kits and brand files",
    category: "listings",
    defaultBadge: "Download Hub",
    actionLabel: "Browse Assets",
    icon: Images,
    to: "/agent-toolbox",
  },
  {
    id: "closing-gift",
    title: "Closing gift",
    subtitle: "Order shirts and a gift for a client closing",
    category: "clients",
    defaultBadge: "Client Care",
    actionLabel: "Order Package",
    icon: Gift,
    to: "/closing-gift",
  },
  {
    id: "net-proceeds",
    title: "Net proceeds calculator",
    subtitle: "Show a seller what they'll walk away with",
    category: "clients",
    defaultBadge: "Financial Tool",
    actionLabel: "Calculate Net",
    icon: Calculator,
    to: "/seller-net-proceeds",
  },
  {
    id: "outbound-referral",
    title: "Outbound referral",
    subtitle: "Send a client to an agent in another market",
    category: "clients",
    defaultBadge: "Client Care",
    actionLabel: "Submit Referral",
    icon: Send,
    to: "/referral-form",
  },
  {
    id: "listing-signs",
    title: "Listing signs",
    subtitle: "Check yard signs and riders in or out",
    category: "listings",
    defaultBadge: "Inventory Portal",
    actionLabel: "Sign Inventory",
    icon: Signpost,
    href: "https://listings.msreginternal.com/",
  },
  {
    id: "order-swag",
    title: "Swag store",
    subtitle: "Team apparel, hats and gear",
    category: "requests",
    defaultBadge: "Shopify Store",
    actionLabel: "Shop Apparel",
    icon: ShoppingBag,
    href: "https://msregswag.com/",
  },
];

/** Splits "/agent-toolbox?tab=events" into the parts the router expects. */
export function hubCardLink(card: HubCardDefinition): {
  href?: string;
  to?: string;
  search?: Record<string, string>;
} {
  if (card.href) return { href: card.href };
  const [to, query] = (card.to ?? "/agents").split("?");
  return { to, search: query ? Object.fromEntries(new URLSearchParams(query)) : undefined };
}

const RECENT_KEY = "msreg-agent-hub-recent";

/** Last few tools opened on this device, newest first. */
export function recentHubCards(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string").slice(0, 3) : [];
  } catch {
    return [];
  }
}

export function rememberHubCard(id: string) {
  try {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify([id, ...recentHubCards().filter((other) => other !== id)].slice(0, 3)),
    );
  } catch {
    /* Private browsing: recents are a convenience, so skip them */
  }
}
