import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, LogOut, Search, Share } from "lucide-react";
import { LegalLinks } from "@/components/agent-page";
import { BrandLogo } from "@/components/brand-logo";
import { CopyButton } from "@/components/copy-button";
import { EmptyState } from "@/components/empty-state";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useAgentAuth } from "@/hooks/use-agent-auth";
import {
  DEFAULT_HUB_CARDS,
  hubCardLink,
  recentHubCards,
  rememberHubCard,
  type HubCardDefinition,
} from "@/lib/hub-cards.config";
import { getPublicHubCardSettings } from "@/lib/hub-card-order.functions";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const Route = createFileRoute("/agents/")({
  component: AgentsHome,
  head: () => ({
    meta: [
      { title: "Agent Hub — MSREG" },
      {
        name: "description",
        content:
          "Submit requests, manage open houses, view upcoming events, grab marketing materials, order swag, and access trusted local vendors.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

const IOS_TIP_KEY = "msreg-agent-hub-ios-tip-dismissed";

const GROUP_LABEL: Record<HubCardDefinition["category"], string> = {
  clients: "For your clients",
  listings: "Listings and open houses",
  requests: "Requests, events and training",
};

/** A note shows beside a tool only when an admin has written one for it. */
type HubTool = HubCardDefinition & { note?: string };

function AgentsHome() {
  const { user } = useAuth();
  const { agent, signOutAgent } = useAgentAuth();
  const [showIosTip, setShowIosTip] = useState(false);
  const [search, setSearch] = useState("");
  const [recentIds] = useState(recentHubCards);

  const userOrAgentEmail = user?.email || agent?.email;

  const { data: swagCredit } = useQuery({
    queryKey: ["agents-home-swag-credit", userOrAgentEmail],
    enabled: !!userOrAgentEmail,
    queryFn: async () => {
      const email = (userOrAgentEmail || "").toLowerCase().trim();
      // Ask only for this person's credit; the row carries a spendable gift card code
      const { data, error } = await (supabase as any)
        .from("shopify_swag_credits")
        .select("recipient_email, balance, gift_card_code")
        .eq("status", "active")
        .ilike("recipient_email", `%${email}%`)
        .order("created_at", { ascending: false });

      if (error || !data) return null;
      return (
        data.find((c: any) => (c.recipient_email || "").toLowerCase().trim() === email) ?? null
      );
    },
  });

  const { data: settings } = useQuery({
    queryKey: ["agent-hub-card-settings"],
    queryFn: () => getPublicHubCardSettings(),
    staleTime: 30_000,
  });

  // The order, hidden tools and notes an admin has set; new tools go last
  const tools = useMemo<HubTool[]>(() => {
    const hidden = new Set(settings?.hiddenIds ?? []);
    const order = settings?.order ?? [];
    const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
    return DEFAULT_HUB_CARDS.filter((card) => !hidden.has(card.id))
      .map((card) => ({ ...card, note: settings?.badgeOverrides?.[card.id]?.trim() || undefined }))
      .sort((a, b) => rank(a.id) - rank(b.id));
  }, [settings]);

  useEffect(() => {
    try {
      if (localStorage.getItem(IOS_TIP_KEY) === "1") return;
      const isIos = /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
      const isStandalone =
        (window.navigator as any).standalone === true ||
        window.matchMedia("(display-mode: standalone)").matches;
      if (isIos && !isStandalone) setShowIosTip(true);
    } catch {
      /* Without storage the tip could never be dismissed, so don't show it */
    }
  }, []);

  const dismissTip = () => {
    try {
      localStorage.setItem(IOS_TIP_KEY, "1");
    } catch {
      /* It will simply show again next time */
    }
    setShowIosTip(false);
  };

  const q = search.trim().toLowerCase();
  const found = q
    ? tools.filter((t) =>
        `${t.title} ${t.subtitle} ${t.note ?? ""} ${t.defaultBadge}`.toLowerCase().includes(q),
      )
    : tools;
  const groups = [...new Set(found.map((t) => t.category))].map((category) => ({
    category,
    items: found.filter((t) => t.category === category),
  }));
  const recent = recentIds
    .map((id) => tools.find((t) => t.id === id))
    .filter((t): t is HubTool => !!t);

  const firstName =
    agent?.full_name?.split(" ")[0] || (user?.user_metadata as any)?.first_name || null;

  return (
    <div className="min-h-screen bg-background pb-[max(2rem,env(safe-area-inset-bottom))] text-foreground">
      <header className="mx-auto flex max-w-6xl items-center gap-1 px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
        <BrandLogo variant="mark" className="w-24" />
        <div className="ml-auto flex items-center gap-1">
          <Button asChild variant="ghost">
            <Link to={user ? "/dashboard" : "/auth"}>{user ? "Staff side" : "Staff sign in"}</Link>
          </Button>
          <ThemeToggle />
          {agent && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Sign out ${agent.full_name}`}
              title={`Sign out ${agent.full_name}`}
              onClick={() => {
                signOutAgent();
                toast.success("You're signed out");
              }}
            >
              <LogOut />
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="pb-8 pt-8 sm:pt-12">
          <h1 className="text-3xl font-semibold leading-tight">
            {firstName ? `Hi ${firstName}, what do you need?` : "What do you need?"}
          </h1>
          <form
            role="search"
            className="relative mt-5 max-w-xl"
            onSubmit={(e) => {
              e.preventDefault();
              if (found.length === 1) document.querySelector<HTMLElement>("[data-tool]")?.click();
            }}
          >
            <Search
              className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Search tools"
              placeholder="Search tools, like net sheet or vendor"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-12 pl-10 text-base"
            />
          </form>

          {!q && recent.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-sm text-muted-foreground">Recent</span>
              {recent.map((tool) => (
                <Button key={tool.id} asChild variant="outline">
                  <ToolLink tool={tool}>
                    <tool.icon aria-hidden />
                    {tool.title}
                  </ToolLink>
                </Button>
              ))}
            </div>
          )}
        </div>

        {!q && swagCredit && Number(swagCredit.balance) > 0 && (
          <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-accent-subtle px-4 py-3">
            <p className="min-w-0 flex-1 basis-64 text-sm">
              You have{" "}
              <strong className="font-semibold">${Number(swagCredit.balance).toFixed(2)}</strong> to
              spend in the swag store. Your code is{" "}
              <code className="font-mono font-medium">{swagCredit.gift_card_code}</code>
            </p>
            <div className="flex gap-2">
              <CopyButton text={swagCredit.gift_card_code} variant="outline" />
              <Button asChild>
                <a href="https://msregswag.com/" target="_blank" rel="noopener noreferrer">
                  Shop swag
                </a>
              </Button>
            </div>
          </div>
        )}

        {groups.length > 0 ? (
          <div className="grid grid-cols-1 items-start gap-x-8 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
            {groups.map(({ category, items }) => (
              <section key={category} aria-labelledby={`tools-${category}`}>
                <h2 id={`tools-${category}`} className="mb-2 text-base font-semibold">
                  {GROUP_LABEL[category]}
                </h2>
                <ul className="-mx-3 stagger-rows">
                  {items.map((tool) => (
                    <li key={tool.id}>
                      <ToolRow tool={tool} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <EmptyState
            title={`No tools match "${search.trim()}"`}
            description="Try a simpler word, or clear the search to see every tool."
            action={{ label: "Clear search", onClick: () => setSearch("") }}
          />
        )}

        {showIosTip && (
          <div className="mt-10 flex items-start gap-4 rounded-lg bg-surface-2 p-4 text-sm">
            <div className="flex-1">
              <h2 className="font-semibold">Keep this on your home screen</h2>
              <p className="mt-1 leading-relaxed text-text-secondary">
                In Safari, tap Share{" "}
                <Share className="mx-0.5 inline h-4 w-4 align-text-bottom" aria-hidden /> and choose
                Add to Home Screen.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={dismissTip}>
              Dismiss
            </Button>
          </div>
        )}

        <footer className="mt-14 text-sm text-muted-foreground">
          <LegalLinks className="justify-start" />
        </footer>
      </main>
    </div>
  );
}

function ToolLink({
  tool,
  children,
  ...props
}: { tool: HubTool } & React.ComponentPropsWithoutRef<"a">) {
  const link = hubCardLink(tool);
  const remember = () => rememberHubCard(tool.id);
  return link.href ? (
    <a {...props} href={link.href} target="_blank" rel="noopener noreferrer" onClick={remember}>
      {children}
    </a>
  ) : (
    <Link {...(props as any)} to={link.to} search={link.search} onClick={remember}>
      {children}
    </Link>
  );
}

function ToolRow({ tool }: { tool: HubTool }) {
  return (
    <ToolLink
      tool={tool}
      data-tool=""
      className="flex items-start gap-3 rounded-md px-3 py-3 transition-[background-color,scale] hover:bg-surface-2 active:scale-[0.97]"
    >
      <tool.icon className="mt-0.5 h-5 w-5 shrink-0 text-accent" strokeWidth={1.75} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[15px] font-medium leading-snug">
          {tool.title}
          {tool.href && (
            <>
              <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </>
          )}
          {tool.note && <Badge variant="secondary">{tool.note}</Badge>}
        </span>
        <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">
          {tool.subtitle}
        </span>
      </span>
    </ToolLink>
  );
}
