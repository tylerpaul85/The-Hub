import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronRight,
  ExternalLink,
  LogOut,
  Menu,
  PanelLeft,
  PanelLeftClose,
  Search,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useActiveIndicator } from "@/hooks/use-active-indicator";
import { useNavAccess } from "@/hooks/use-nav-access";
import { BrandLogo } from "@/components/brand-logo";
import { CommandPalette } from "@/components/command-palette";
import { NotificationBell } from "@/components/notification-bell";
import { QuickHeadlineButton } from "@/components/quick-headline-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  NAV_GROUPS,
  PRIMARY_NAV,
  canOpen,
  findNavItem,
  isOnPage,
  type NavGroup,
  type NavItem,
} from "@/lib/navigation";
import { cn } from "@/lib/utils";

const GROUPS_KEY = "msreg-hub-nav-groups";
const COLLAPSED_KEY = "msreg-hub-nav-collapsed";

function readStored<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Private browsing: the preference just won't be remembered */
  }
}

function usePendingCount(table: string, queryKey: string) {
  const { data = 0 } = useQuery({
    queryKey: [queryKey],
    queryFn: async () => {
      const { count, error } = await (supabase as any)
        .from(table)
        .select("*", { count: "exact", head: true })
        .eq("status", "pending");
      return error ? 0 : (count ?? 0);
    },
    staleTime: 1000 * 30,
  });
  return data as number;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut, role } = useAuth();
  const access = useNavAccess();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => readStored(COLLAPSED_KEY, false));

  const counts: Record<string, number> = {
    "/requests": usePendingCount("marketing_requests", "shell-pending-marketing-count"),
    "/inventory": usePendingCount("closing_gift_requests", "shell-pending-gifts-count"),
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    const onOpen = () => setSearchOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("open-command-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("open-command-palette", onOpen);
    };
  }, []);

  const primary = PRIMARY_NAV.filter((item) => canOpen(item, access));
  const groups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => !item.searchOnly && canOpen(item, access)),
      })).filter((group) => group.items.length > 0),
    [access],
  );

  const meta = user?.user_metadata as { first_name?: string; last_name?: string } | undefined;
  const userName =
    [meta?.first_name, meta?.last_name].filter(Boolean).join(" ") || user?.email || "Account";
  const pageTitle = findNavItem(pathname)?.label ?? "MSREG Hub";

  const toggleCollapsed = () => {
    setCollapsed(!collapsed);
    store(COLLAPSED_KEY, !collapsed);
  };

  return (
    <div className="flex h-screen h-[100dvh] w-full max-w-full overflow-hidden bg-bg text-foreground">
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />

      <aside
        className={cn("hidden shrink-0 flex-col bg-sidebar md:flex", collapsed ? "w-16" : "w-60")}
      >
        <div
          className={cn(
            "flex shrink-0 items-center",
            collapsed ? "h-14 justify-center" : "px-5 pb-3 pt-4",
          )}
        >
          <Link to="/dashboard" aria-label="MSREG Hub, go to Today" className="flex rounded-sm">
            <BrandLogo label="" className={collapsed ? "w-11" : "w-28"} />
          </Link>
        </div>

        <Navigation
          primary={primary}
          groups={groups}
          counts={counts}
          pathname={pathname}
          collapsed={collapsed}
        />

        <div
          className={cn(
            "flex shrink-0 gap-1 p-2",
            collapsed ? "flex-col items-center" : "items-center",
          )}
        >
          <Button
            asChild
            variant="ghost"
            size={collapsed ? "icon" : "default"}
            className={cn(
              "text-text-secondary hover:bg-surface-3",
              !collapsed && "flex-1 justify-start px-3",
            )}
          >
            <Link to="/agents" title="Open Agent Hub">
              <ExternalLink aria-hidden />
              <span className={collapsed ? "sr-only" : undefined}>Agent Hub</span>
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleCollapsed}
            className="text-text-secondary hover:bg-surface-3"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeft /> : <PanelLeftClose />}
          </Button>
        </div>
      </aside>

      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-30 shrink-0 border-b border-border bg-bg pt-[env(safe-area-inset-top,0px)]">
          <div className="flex h-14 items-center gap-2 px-4 sm:px-6">
            <span className="truncate text-base font-semibold md:hidden">{pageTitle}</span>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hidden h-9 w-72 cursor-pointer items-center gap-2 rounded-md border border-border bg-surface-1 px-3 text-sm text-muted-foreground transition-colors hover:border-text-muted hover:text-foreground md:flex"
            >
              <Search className="h-4 w-4" aria-hidden />
              Go to a page
              <kbd className="ml-auto font-sans text-xs">⌘K</kbd>
            </button>

            <div className="ml-auto flex shrink-0 items-center gap-1">
              <QuickHeadlineButton />
              <NotificationBell />
              <ThemeToggle className="hidden md:inline-flex" />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Your account">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-3 text-xs font-semibold">
                      {userName[0].toUpperCase()}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <div className="px-2 pb-2 pt-1.5">
                    <div className="truncate text-sm font-medium">{userName}</div>
                    <div className="text-xs text-muted-foreground first-letter:uppercase">
                      {role ? role.replace(/_/g, " ") : "Staff"}
                    </div>
                  </div>
                  <DropdownMenuItem asChild className="cursor-pointer">
                    <Link to="/agents">
                      <ExternalLink /> Open Agent Hub
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={signOut} className="cursor-pointer">
                    <LogOut /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden pb-20 md:pb-8">{children}</main>

        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface-1 pb-[env(safe-area-inset-bottom,0px)] md:hidden"
        >
          <div className="grid h-16 auto-cols-fr grid-flow-col">
            {primary.map((item) => (
              <Link
                key={item.to}
                to={item.to as any}
                className={tabClass(isOnPage(pathname, item.to))}
              >
                <span className="relative">
                  <item.icon className="h-5 w-5" aria-hidden />
                  {counts[item.to] > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 text-primary-foreground">
                      {counts[item.to] > 99 ? "99+" : counts[item.to]}
                    </span>
                  )}
                </span>
                {item.label}
              </Link>
            ))}
            <button type="button" onClick={() => setSearchOpen(true)} className={tabClass(false)}>
              <Search className="h-5 w-5" aria-hidden />
              Search
            </button>
            <button type="button" onClick={() => setMenuOpen(true)} className={tabClass(false)}>
              <Menu className="h-5 w-5" aria-hidden />
              Menu
            </button>
          </div>
        </nav>

        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent
            side="left"
            className="flex h-full w-[min(20rem,85vw)] flex-col gap-0 bg-sidebar p-0"
          >
            <SheetHeader className="px-5 pb-2 pt-[max(1.25rem,calc(env(safe-area-inset-top,0px)+0.75rem))]">
              <SheetTitle className="text-left text-base">Menu</SheetTitle>
            </SheetHeader>
            <Navigation
              primary={primary}
              groups={groups}
              counts={counts}
              pathname={pathname}
              onNavigate={() => setMenuOpen(false)}
            />
            <div className="flex items-center justify-between gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-2">
              <Button
                asChild
                variant="ghost"
                className="justify-start text-text-secondary hover:bg-surface-3"
              >
                <Link to="/agents">
                  <ExternalLink aria-hidden /> Agent Hub
                </Link>
              </Button>
              <ThemeToggle />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  );
}

function tabClass(active: boolean) {
  return cn(
    "flex cursor-pointer flex-col items-center justify-center gap-1 text-xs font-medium transition-colors",
    active ? "text-accent" : "text-muted-foreground",
  );
}

function Navigation({
  primary,
  groups,
  counts,
  pathname,
  collapsed = false,
  onNavigate,
}: {
  primary: NavItem[];
  groups: NavGroup[];
  counts: Record<string, number>;
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  useActiveIndicator(listRef, indicatorRef, "[data-current]", "data-current");

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    readStored(GROUPS_KEY, {}),
  );
  const isOpen = (group: NavGroup) =>
    collapsed ||
    (openGroups[group.id] ??
      (!group.startsClosed || group.items.some((item) => isOnPage(pathname, item.to))));
  const toggle = (group: NavGroup) => {
    const next = { ...openGroups, [group.id]: !isOpen(group) };
    setOpenGroups(next);
    store(GROUPS_KEY, next);
  };

  const link = (item: NavItem) => {
    const active = isOnPage(pathname, item.to);
    const count = counts[item.to] ?? 0;
    return (
      <Link
        key={item.to}
        to={item.to as any}
        onClick={onNavigate}
        data-current={active ? "" : undefined}
        aria-current={active ? "page" : undefined}
        title={collapsed ? item.label : undefined}
        className={cn(
          "relative z-[1] flex h-9 items-center gap-3 rounded-md text-sm transition-colors pointer-coarse:h-11",
          collapsed ? "justify-center" : "px-3",
          active
            ? "font-medium text-foreground"
            : "text-text-secondary hover:bg-surface-3 hover:text-foreground",
        )}
      >
        <item.icon className={cn("h-4 w-4 shrink-0", active && "text-accent")} aria-hidden />
        <span className={collapsed ? "sr-only" : "truncate"}>{item.label}</span>
        {count > 0 &&
          (collapsed ? (
            <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-primary" />
          ) : (
            <span className="ml-auto text-xs font-medium tabular-nums text-accent">
              {count}
              <span className="sr-only"> waiting</span>
            </span>
          ))}
      </Link>
    );
  };

  return (
    <nav aria-label="Main" className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
      <div ref={listRef} className="relative">
        <span
          ref={indicatorRef}
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 rounded-md bg-surface-1 opacity-0 ring-1 ring-border transition-[transform,height] duration-200 ease-in-out"
        />
        <div className="space-y-0.5">{primary.map(link)}</div>
        {groups.map((group) => {
          const open = isOpen(group);
          return (
            <div key={group.id} className={collapsed ? "mt-3" : "mt-5"}>
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggle(group)}
                  aria-expanded={open}
                  className="flex h-8 w-full cursor-pointer items-center justify-between rounded-md px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  {group.label}
                  <ChevronRight
                    className={cn(
                      "h-3.5 w-3.5 transition-transform ease-in-out",
                      open && "rotate-90",
                    )}
                    aria-hidden
                  />
                </button>
              )}
              {open && <div className="space-y-0.5">{group.items.map(link)}</div>}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
