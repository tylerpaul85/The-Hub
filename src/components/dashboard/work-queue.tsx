import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useNavAccess } from "@/hooks/use-nav-access";
import { useContentDetail } from "@/components/content-detail-provider";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { STATUS_CLASS, STATUS_LABEL, type ContentItem, type Status } from "@/lib/content";
import { formatDay } from "@/lib/dates";
import { officeName } from "@/lib/offices";
import { cn } from "@/lib/utils";

const db = supabase as any;

interface MarketingRequest {
  id: string;
  agent_name: string;
  agent_email: string;
  request_types: string[] | null;
  property_address: string | null;
  priority: string | null;
  deadline: string | null;
  description: string | null;
  created_at: string;
}

interface GiftRequest {
  id: string;
  agent_name: string;
  client_first_name: string;
  client_last_name: string;
  closing_date: string | null;
  closing_location: string | null;
}

interface Referral {
  id: string;
  agent_name: string;
  client_name: string;
  transaction_type: string | null;
  timeline: string | null;
  status: string;
}

type QueueId = "requests" | "gifts" | "referrals" | "content";

const QUEUES: Record<QueueId, { label: string; to: string; all: string; empty: string }> = {
  requests: {
    label: "Requests",
    to: "/requests",
    all: "All requests",
    empty: "New marketing requests from agents show up here.",
  },
  gifts: {
    label: "Closing gifts",
    to: "/inventory",
    all: "All closing gifts",
    empty: "Gift orders show up here when an agent has a closing.",
  },
  referrals: {
    label: "Referrals",
    to: "/admin/referrals",
    all: "All referrals",
    empty: "Outbound referrals that need an agent show up here.",
  },
  content: {
    label: "Content",
    to: "/calendar",
    all: "Content calendar",
    empty: "Posts that need your review or changes show up here.",
  },
};

const matches = (query: string, ...fields: Array<string | null | undefined>) =>
  !query || fields.some((field) => field?.toLowerCase().includes(query));

/** Everything waiting on the team, in one list, with the next action on each row. */
export function WorkQueue() {
  const { user, isAdmin } = useAuth();
  const access = useNavAccess();
  const detail = useContentDetail();
  const qc = useQueryClient();
  const [chosen, setChosen] = useState<QueueId | null>(null);
  const [search, setSearch] = useState("");
  const [viewing, setViewing] = useState<MarketingRequest | null>(null);

  const requests = useQuery({
    queryKey: ["ops-pulse-pending-marketing-requests"],
    queryFn: async () => {
      const { data, error } = await db
        .from("marketing_requests")
        .select(
          "id, agent_name, agent_email, request_types, property_address, priority, deadline, description, created_at",
        )
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as MarketingRequest[];
    },
  });

  const gifts = useQuery({
    queryKey: ["ops-pulse-closing-gifts"],
    queryFn: async () => {
      const { data, error } = await db
        .from("closing_gift_requests")
        .select(
          "id, agent_name, client_first_name, client_last_name, closing_date, closing_location",
        )
        .eq("status", "pending")
        .order("closing_date", { ascending: true });
      if (error) throw error;
      return (data ?? []) as GiftRequest[];
    },
  });

  const referrals = useQuery({
    queryKey: ["ops-pulse-outbound-referrals"],
    enabled: !access.isClientCareOnly,
    queryFn: async () => {
      const { data, error } = await db
        .from("outbound_referrals")
        .select("id, agent_name, client_name, transaction_type, timeline, status")
        .in("status", ["pending", "assigned"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Referral[];
    },
  });

  const content = useQuery({
    queryKey: ["ops-queue-content", isAdmin, user?.id],
    enabled: !!user && !access.isClientCareOnly,
    queryFn: async () => {
      let query = db.from("content_items").select("*").order("scheduled_at", { ascending: true });
      query = isAdmin
        ? query.in("status", ["pending_re_approval", "in_review"])
        : query.eq("status", "needs_revision").eq("created_by", user!.id);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as ContentItem[];
    },
  });

  const approve = useMutation({
    mutationFn: async (request: MarketingRequest) => {
      const { error } = await db
        .from("marketing_requests")
        .update({
          status: "approved",
          reviewed_at: new Date().toISOString(),
          reviewed_by: user?.id,
        })
        .eq("id", request.id);
      if (error) throw error;
    },
    onSuccess: (_data, request) => {
      toast.success(`Approved ${request.agent_name}'s request`);
      qc.invalidateQueries({ queryKey: ["ops-pulse-pending-marketing-requests"] });
      qc.invalidateQueries({ queryKey: ["shell-pending-marketing-count"] });
      qc.invalidateQueries({ queryKey: ["marketing-requests"] });
      setViewing(null);
    },
    onError: () => toast.error("The request wasn't approved. Check your connection and try again."),
  });

  const fulfill = useMutation({
    mutationFn: async (gift: GiftRequest) => {
      const { error } = await db
        .from("closing_gift_requests")
        .update({ status: "fulfilled" })
        .eq("id", gift.id);
      if (error) throw error;
    },
    onSuccess: (_data, gift) => {
      toast.success(`Marked ${gift.client_first_name} ${gift.client_last_name}'s gift as sent`);
      qc.invalidateQueries({ queryKey: ["ops-pulse-closing-gifts"] });
      qc.invalidateQueries({ queryKey: ["shell-pending-gifts-count"] });
    },
    onError: () => toast.error("The gift wasn't updated. Check your connection and try again."),
  });

  const results: Record<
    QueueId,
    { data?: unknown[]; isLoading: boolean; isError: boolean; refetch: () => unknown }
  > = {
    requests,
    gifts,
    referrals,
    content,
  };
  const visible = (Object.keys(QUEUES) as QueueId[]).filter(
    (id) => !access.isClientCareOnly || id === "requests" || id === "gifts",
  );

  // Open on the first queue with something in it, until someone picks a tab
  const active = chosen ?? visible.find((id) => (results[id].data?.length ?? 0) > 0) ?? visible[0];
  const current = results[active];
  const queue = QUEUES[active];
  const q = search.trim().toLowerCase();

  const rows = useMemo<ReactNode[]>(() => {
    if (active === "requests") {
      const isRush = (r: MarketingRequest) => r.priority === "high" || r.priority === "urgent";
      return [...(requests.data ?? [])]
        .sort((a, b) => Number(isRush(b)) - Number(isRush(a)))
        .filter((r) =>
          matches(q, r.agent_name, r.property_address, r.description, r.request_types?.join(" ")),
        )
        .map((r) => {
          const rush = isRush(r);
          return (
            <Row
              key={r.id}
              title={r.request_types?.join(", ") || "Marketing request"}
              badge={rush && <Badge variant="destructive">Rush</Badge>}
              detail={[
                r.agent_name,
                r.property_address,
                r.deadline ? `Due ${formatDay(r.deadline)}` : `Sent ${formatDay(r.created_at)}`,
              ]}
              onOpen={() => setViewing(r)}
              actions={
                <Button
                  size="sm"
                  variant="outline"
                  disabled={approve.isPending && approve.variables?.id === r.id}
                  onClick={() => approve.mutate(r)}
                >
                  Approve
                </Button>
              }
            />
          );
        });
    }
    if (active === "gifts") {
      return (gifts.data ?? [])
        .filter((g) => matches(q, g.agent_name, g.client_first_name, g.client_last_name))
        .map((g) => (
          <Row
            key={g.id}
            title={`${g.client_first_name} ${g.client_last_name}`}
            detail={[
              `For ${g.agent_name}`,
              g.closing_date && `Closes ${formatDay(g.closing_date)}`,
              g.closing_location && officeName(g.closing_location),
            ]}
            actions={
              <Button
                size="sm"
                variant="outline"
                disabled={fulfill.isPending && fulfill.variables?.id === g.id}
                onClick={() => fulfill.mutate(g)}
              >
                Mark sent
              </Button>
            }
          />
        ));
    }
    if (active === "referrals") {
      return (referrals.data ?? [])
        .filter((r) => matches(q, r.agent_name, r.client_name))
        .map((r) => (
          <Row
            key={r.id}
            title={r.client_name}
            badge={r.status === "pending" && <Badge variant="warning">Needs an agent</Badge>}
            detail={[`From ${r.agent_name}`, r.transaction_type, r.timeline]}
            actions={
              <Button asChild size="sm" variant="outline">
                <Link to="/admin/referrals">Open</Link>
              </Button>
            }
          />
        ));
    }
    return (content.data ?? [])
      .filter((c) => matches(q, c.title))
      .map((c) => (
        <Row
          key={c.id}
          title={c.title}
          badge={
            <StatusBadge className={STATUS_CLASS[c.status as Status]}>
              {STATUS_LABEL[c.status as Status]}
            </StatusBadge>
          }
          detail={[`Scheduled ${formatDay(c.scheduled_at, "EEE, MMM d")}`]}
          onOpen={() => detail.open(c.id)}
          actions={
            <Button size="sm" variant="outline" onClick={() => detail.open(c.id)}>
              Review
            </Button>
          }
        />
      ));
  }, [
    active,
    q,
    requests.data,
    gifts.data,
    referrals.data,
    content.data,
    approve,
    fulfill,
    detail,
  ]);

  const total = current.data?.length ?? 0;

  return (
    <section aria-label="Waiting on the team">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Tabs value={active} onValueChange={(v) => setChosen(v as QueueId)} className="max-w-full">
          <TabsList aria-label="Queues">
            {visible.map((id) => {
              const count = results[id].data?.length ?? 0;
              return (
                <TabsTrigger key={id} value={id}>
                  {QUEUES[id].label}
                  {count > 0 && <span className="tabular-nums text-muted-foreground">{count}</span>}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>
        {(total > 5 || search) && (
          <div className="relative w-full sm:ml-auto sm:w-52">
            <Search
              className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name or address"
              aria-label={`Filter ${queue.label.toLowerCase()}`}
              className="pl-8"
            />
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-surface-1">
        {current.isLoading ? (
          <QueueSkeleton />
        ) : current.isError ? (
          <EmptyState
            title={`${queue.label} didn't load`}
            description="Check your connection, then try again."
            action={{ label: "Try again", onClick: () => current.refetch() }}
          />
        ) : rows.length === 0 ? (
          q ? (
            <EmptyState
              title={`Nothing matches "${search.trim()}"`}
              description="Try a shorter name, or clear the filter to see everything."
              action={{ label: "Clear filter", onClick: () => setSearch("") }}
            />
          ) : (
            <EmptyState title="All caught up" description={queue.empty} />
          )
        ) : (
          <ul key={active} className="stagger-rows divide-y divide-border-subtle">
            {rows}
          </ul>
        )}
      </div>

      <div className="mt-3">
        <Link
          to={queue.to as any}
          search={(active === "content" ? {} : undefined) as any}
          className="text-sm text-text-secondary underline-offset-4 hover:text-foreground hover:underline"
        >
          {queue.all}
        </Link>
      </div>

      <Dialog open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{viewing?.request_types?.join(", ") || "Marketing request"}</DialogTitle>
            <DialogDescription>
              {viewing?.agent_name}, {viewing?.agent_email}
            </DialogDescription>
          </DialogHeader>
          {viewing && (
            <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <Fact label="Due">
                {viewing.deadline ? formatDay(viewing.deadline, "EEEE, MMM d") : "No deadline"}
              </Fact>
              <Fact label="Property">{viewing.property_address || "Not for a listing"}</Fact>
              <Fact label="What they need" wide>
                <span className="whitespace-pre-wrap">
                  {viewing.description || "No details were added."}
                </span>
              </Fact>
            </dl>
          )}
          <DialogFooter className="gap-2">
            <Button asChild variant="outline">
              <Link to="/requests">Open in requests</Link>
            </Button>
            <Button disabled={approve.isPending} onClick={() => viewing && approve.mutate(viewing)}>
              {approve.isPending ? "Approving…" : "Approve"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Row({
  title,
  badge,
  detail,
  onOpen,
  actions,
}: {
  title: string;
  badge?: ReactNode;
  detail: Array<string | null | undefined | false>;
  onOpen?: () => void;
  actions: ReactNode;
}) {
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-sm font-medium">{title}</span>
        {badge}
      </span>
      <span className="mt-0.5 block truncate text-sm text-muted-foreground">
        {detail.filter(Boolean).join(", ")}
      </span>
    </>
  );
  return (
    <li
      className={cn(
        "flex items-center gap-3 px-4 py-3 transition-colors",
        onOpen && "hover:bg-surface-2",
      )}
    >
      {onOpen ? (
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 cursor-pointer text-left">
          {body}
        </button>
      ) : (
        <div className="min-w-0 flex-1">{body}</div>
      )}
      <div className="shrink-0">{actions}</div>
    </li>
  );
}

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function QueueSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="divide-y divide-border-subtle">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3.5 w-3/5" />
          </div>
          <Skeleton className="h-8 w-20" />
        </div>
      ))}
    </div>
  );
}
