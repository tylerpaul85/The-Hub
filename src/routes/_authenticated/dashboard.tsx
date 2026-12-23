import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { CopyButton } from "@/components/copy-button";
import { WorkQueue } from "@/components/dashboard/work-queue";
import { MyRocksWidget } from "@/components/my-rocks-widget";
import { MyTasksWidget } from "@/components/my-tasks-widget";
import { officeName } from "@/lib/offices";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: Dashboard,
  head: () => ({ meta: [{ title: "Today — MSREG Hub" }] }),
});

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function Dashboard() {
  const { user } = useAuth();
  const firstName = (user?.user_metadata as { first_name?: string } | undefined)?.first_name;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold leading-tight">
          {greeting()}
          {firstName ? `, ${firstName}` : ""}
        </h1>
        <p className="mt-1 text-sm text-text-secondary">{format(new Date(), "EEEE, MMMM d")}</p>
      </header>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <WorkQueue />
        <div className="space-y-8">
          <OnDutyToday />
          <MyTasksWidget />
          <MyRocksWidget />
        </div>
      </div>
    </div>
  );
}

interface DutyShift {
  office: string | null;
  agentName: string;
}

function OnDutyToday() {
  const now = new Date();
  const [year, month, day] = [now.getFullYear(), now.getMonth() + 1, now.getDate()];

  const { data: shifts = [], isLoading } = useQuery({
    queryKey: ["today-duty-briefing", year, month, day],
    queryFn: async (): Promise<DutyShift[]> => {
      const { data: assignments, error } = await (supabase as any)
        .from("duty_calendar")
        .select("duty_day, office, assigned_agent_id")
        .eq("year", year)
        .eq("month", month)
        .eq("duty_day", day);
      if (error || !assignments?.length) return [];

      const ids = assignments.map((a: any) => a.assigned_agent_id).filter(Boolean);
      if (ids.length === 0) return [];
      const { data: agents } = await (supabase as any)
        .from("duty_calendar_agents")
        .select("id, name")
        .in("id", ids);
      const names = new Map<string, string>((agents ?? []).map((a: any) => [a.id, a.name]));

      return assignments
        .filter((a: any) => a.assigned_agent_id)
        .map((a: any) => ({
          office: a.office,
          agentName: names.get(a.assigned_agent_id) ?? "Unknown agent",
        }));
    },
    staleTime: 1000 * 60 * 5,
  });

  const message = () =>
    [
      `On duty today (${format(new Date(), "EEEE, MMM d")})`,
      ...shifts.map((s) => `${officeName(s.office)}: ${s.agentName}`),
    ].join("\n");

  return (
    <section>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-base font-semibold">On duty today</h2>
        {shifts.length > 0 && (
          <CopyButton text={message} variant="ghost" className="-mr-2" title="Copy as a message" />
        )}
      </div>
      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : shifts.length > 0 ? (
        <dl className="space-y-1.5 text-sm">
          {shifts.map((shift, i) => (
            <div key={i} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{officeName(shift.office)}</dt>
              <dd className="truncate font-medium">{shift.agentName}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-text-secondary">
          Nobody is scheduled.{" "}
          <Link to="/duty-calendar" className="text-accent underline-offset-4 hover:underline">
            Assign someone
          </Link>
        </p>
      )}
    </section>
  );
}
