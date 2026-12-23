import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { formatDay, todayKey } from "@/lib/dates";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";

const sb = supabase as any;

type Item = {
  kind: "task" | "todo";
  id: string;
  title: string;
  due_date: string | null;
  status?: string;
  recurring?: boolean;
};

/** Enough to plan the day. The rest are one click away. */
const SHOWN = 6;

export function MyTasksWidget() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: tasks = [], isLoading: loadingTasks } = useQuery({
    queryKey: ["my-tasks", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await sb
        .from("tasks")
        .select("id,title,due_date,status")
        .eq("owner", user!.id)
        .neq("status", "complete")
        .order("due_date", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: todos = [], isLoading: loadingTodos } = useQuery({
    queryKey: ["my-todos-widget", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await sb
        .from("todos")
        .select("id,title,due_date,completed")
        .eq("owner", user!.id)
        .eq("completed", false)
        .order("due_date");
      if (error) throw error;
      return data ?? [];
    },
  });

  const isLoading = loadingTasks || loadingTodos;

  const toggleTodo = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await sb.from("todos").update({ completed: true }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-todos-widget"] }),
  });

  const toggleTask = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await sb.from("tasks").update({ status: "complete" }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
    },
  });

  const items: Item[] = [
    ...tasks.map((t: any) => ({
      kind: "task" as const,
      id: t.id,
      title: t.title,
      due_date: t.due_date,
      status: t.status,
    })),
    ...todos.map((t: any) => ({
      kind: "todo" as const,
      id: t.id,
      title: t.title,
      due_date: t.due_date,
    })),
  ].sort((a, b) => {
    if (!a.due_date) return 1;
    if (!b.due_date) return -1;
    return a.due_date.localeCompare(b.due_date);
  });

  const today = todayKey();

  return (
    <section className="min-w-0 w-full">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">My tasks</h2>
        <Link
          to="/tasks"
          className="text-sm text-text-secondary underline-offset-4 hover:text-foreground hover:underline"
        >
          {items.length > SHOWN ? `See all ${items.length}` : "See all"}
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
        {!isLoading && items.length === 0 && (
          <p className="px-2 text-sm text-text-secondary">You're all caught up.</p>
        )}
        {!isLoading &&
          items.slice(0, SHOWN).map((t) => {
            const overdue = t.due_date && t.due_date < today;
            if (t.kind === "todo") {
              return (
                <div
                  key={`todo-${t.id}`}
                  className="rounded-md px-2 py-2 flex items-center gap-2.5 min-w-0"
                >
                  <Checkbox
                    className="shrink-0"
                    checked={false}
                    onCheckedChange={() => toggleTodo.mutate(t.id)}
                    aria-label={`Mark ${t.title} done`}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm truncate">{t.title}</div>
                    <div
                      className={cn(
                        "text-xs mt-px truncate",
                        overdue ? "text-danger" : "text-muted-foreground",
                      )}
                    >
                      {t.due_date
                        ? `${overdue ? "Overdue, was due" : "Due"} ${formatDay(t.due_date)}`
                        : "No due date"}
                      {", from L10"}
                    </div>
                  </div>
                </div>
              );
            }
            return (
              <div
                key={`task-${t.id}`}
                className="rounded-md px-2 py-2 flex items-center gap-2.5 hover:bg-surface-2 transition-colors duration-100 group min-w-0"
              >
                <Checkbox
                  className="shrink-0"
                  checked={false}
                  onCheckedChange={() => toggleTask.mutate(t.id)}
                  aria-label={`Mark ${t.title} done`}
                />
                <Link to="/tasks" search={{ open: t.id } as any} className="flex-1 min-w-0">
                  <div className="text-sm truncate  transition-colors">{t.title}</div>
                  <div
                    className={cn(
                      "text-xs mt-px truncate",
                      overdue ? "text-danger" : "text-muted-foreground",
                    )}
                  >
                    {t.due_date
                      ? `${overdue ? "Overdue, was due" : "Due"} ${formatDay(t.due_date)}`
                      : "No due date"}
                    {t.status && t.status !== "todo" ? `, ${t.status.replace(/_/g, " ")}` : ""}
                  </div>
                </Link>
              </div>
            );
          })}
      </div>
    </section>
  );
}
