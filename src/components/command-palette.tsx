import { useEffect, useMemo, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { ExternalLink, LogOut, SunMoon } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/hooks/use-auth";
import { useNavAccess } from "@/hooks/use-nav-access";
import { NAV_GROUPS, PRIMARY_NAV, canOpen, findNavItem, type NavItem } from "@/lib/navigation";

const RECENT_KEY = "msreg-hub-recent";

function readRecent(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { signOut } = useAuth();
  const access = useNavAccess();
  const { toggleTheme } = useTheme();
  const [recent, setRecent] = useState<string[]>([]);

  // Remember visited pages, so the usual few are at the top when search opens
  useEffect(() => {
    const item = findNavItem(pathname);
    if (!item) return;
    const next = [item.to, ...readRecent().filter((to) => to !== item.to)].slice(0, 6);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* Private browsing: recents are a convenience, so skip them */
    }
    setRecent(next);
  }, [pathname]);

  const groups = useMemo(
    () =>
      [{ id: "main", label: "Everyday", items: PRIMARY_NAV }, ...NAV_GROUPS]
        .map((group) => ({ ...group, items: group.items.filter((item) => canOpen(item, access)) }))
        .filter((group) => group.items.length > 0),
    [access],
  );

  const recentItems = useMemo(() => {
    const all = groups.flatMap((group) => group.items);
    return recent
      .filter((to) => pathname !== to)
      .map((to) => all.find((item) => item.to === to))
      .filter((item): item is NavItem => !!item)
      .slice(0, 4);
  }, [groups, recent, pathname]);

  const go = (to: string) => {
    onOpenChange(false);
    navigate({ to: to as any });
  };

  const row = (item: NavItem, scope: string) => (
    <CommandItem
      key={`${scope}-${item.to}`}
      value={`${scope} ${item.label}`}
      keywords={[item.label, ...(item.keywords?.split(" ") ?? [])]}
      onSelect={() => go(item.to)}
      className="min-h-10 cursor-pointer gap-3"
    >
      <item.icon className="text-muted-foreground" aria-hidden />
      {item.label}
    </CommandItem>
  );

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Go to a page" />
      <CommandList className="max-h-[min(420px,60vh)]">
        <CommandEmpty>
          Nothing matches that. Try a simpler word, like "gifts" or "duty".
        </CommandEmpty>
        {recentItems.length > 0 && (
          <CommandGroup heading="Recent">{recentItems.map((i) => row(i, "recent"))}</CommandGroup>
        )}
        {groups.map((group) => (
          <CommandGroup key={group.id} heading={group.label}>
            {group.items.map((item) => row(item, group.label))}
          </CommandGroup>
        ))}
        <CommandGroup heading="Actions">
          <CommandItem
            onSelect={() => go("/agents")}
            keywords={["agents", "portal", "public"]}
            className="min-h-10 cursor-pointer gap-3"
          >
            <ExternalLink className="text-muted-foreground" aria-hidden />
            Open Agent Hub
          </CommandItem>
          <CommandItem
            onSelect={() => {
              onOpenChange(false);
              toggleTheme();
            }}
            keywords={["dark", "light", "theme"]}
            className="min-h-10 cursor-pointer gap-3"
          >
            <SunMoon className="text-muted-foreground" aria-hidden />
            Switch light or dark
          </CommandItem>
          <CommandItem
            onSelect={() => {
              onOpenChange(false);
              signOut();
            }}
            keywords={["log out"]}
            className="min-h-10 cursor-pointer gap-3"
          >
            <LogOut className="text-muted-foreground" aria-hidden />
            Sign out
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
