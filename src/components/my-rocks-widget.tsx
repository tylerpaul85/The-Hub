import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { StatusBadge } from "@/components/ui/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ROCK_STATUS_CLASS, ROCK_STATUS_LABEL, currentQuarter, type Rock } from "@/lib/eos";
import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/dates";

const sb = supabase as any;

export function MyRocksWidget() {
  const { user } = useAuth();
  const quarter = currentQuarter();

  const { data: rocks = [], isLoading } = useQuery({
    queryKey: ["my-rocks", user?.id, quarter],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await sb
        .from("rocks")
        .select("*")
        .eq("owner", user!.id)
        .eq("quarter", quarter)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as Rock[];
    },
  });

  return (
    <section className="min-w-0 w-full">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">My rocks, {quarter}</h2>
        <Link
          to="/eos/rocks"
          className="text-sm text-text-secondary underline-offset-4 hover:text-foreground hover:underline"
        >
          See all
        </Link>
      </div>
      <div className="-mx-2 min-w-0">
        {isLoading && (
          <div className="space-y-2.5 px-2 py-1">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        )}
        {!isLoading && rocks.length === 0 && (
          <p className="px-2 text-sm text-text-secondary">No rocks assigned to you this quarter.</p>
        )}
        {!isLoading &&
          rocks.map((r) => (
            <Link
              key={r.id}
              to="/eos/rocks"
              className="rounded-md px-2 py-2 flex items-center gap-2.5 hover:bg-surface-2 transition-colors duration-100 min-w-0"
            >
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{r.title}</div>
                {r.due_date && (
                  <div className="text-xs text-muted-foreground mt-px truncate">
                    Due {formatDay(r.due_date)}
                  </div>
                )}
              </div>
              <StatusBadge className={cn("shrink-0", ROCK_STATUS_CLASS[r.status])}>
                {ROCK_STATUS_LABEL[r.status]}
              </StatusBadge>
            </Link>
          ))}
      </div>
    </section>
  );
}
