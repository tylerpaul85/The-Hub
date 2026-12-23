import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  parseISO,
  startOfMonth,
  startOfToday,
} from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AgentHeader, AgentIntro } from "@/components/agent-page";
import { cn } from "@/lib/utils";
import { OFFICE_NAMES } from "@/lib/offices";
import { useAgentAuth } from "@/hooks/use-agent-auth";
import { useAuth } from "@/hooks/use-auth";
import {
  publicListActiveAgents,
  publicListAvailability,
  publicSubmitAvailability,
  publicDeleteAvailability,
} from "@/lib/agent-availability.functions";
import { confirmAction } from "@/components/confirm-action";

export const Route = createFileRoute("/availability")({
  ssr: false,
  component: PublicAvailabilityPage,
  head: () => ({
    meta: [
      { title: "Duty day time off — MSREG Hub" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});


const STORAGE_KEY = "msreg-availability-selected-agent";

function PublicAvailabilityPage() {
  const qc = useQueryClient();
  const { agent: loggedInAgent } = useAgentAuth();
  const { user: authUser } = useAuth();

  const allAgents = useServerFn(publicListActiveAgents);
  const listForAgent = useServerFn(publicListAvailability);
  const save = useServerFn(publicSubmitAvailability);
  const remove = useServerFn(publicDeleteAvailability);

  const agentsQ = useQuery({ queryKey: ["pub-duty-agents"], queryFn: () => allAgents() });

  const [selectedAgent, setSelectedAgent] = useState<string>("");
  // Schedules are built a month ahead, so start on the next one
  const [month, setMonth] = useState(() => startOfMonth(addMonths(new Date(), 1)));
  const monthName = format(month, "MMMM yyyy");

  // Track if user explicitly clicked/changed the agent dropdown in this session
  const userChangedManual = useRef(false);

  // Intelligent auto-match for whoever is signed in (Tyler, agent accounts, or client care)
  useEffect(() => {
    if (!agentsQ.data || agentsQ.data.length === 0) return;

    // If user already manually selected an agent in this session, keep their choice
    if (userChangedManual.current && selectedAgent) return;

    const emails = [loggedInAgent?.email, authUser?.email]
      .filter(Boolean)
      .map((e) => e!.toLowerCase().trim());

    const names = [
      loggedInAgent?.full_name,
      (authUser?.user_metadata as any)?.full_name,
      (authUser?.user_metadata as any)?.name,
    ]
      .filter(Boolean)
      .map((n) => n!.toLowerCase().trim());

    let match: any = null;

    // Tier 1: exact email match
    for (const a of agentsQ.data) {
      if (a.email && emails.includes(a.email.toLowerCase().trim())) {
        match = a;
        break;
      }
    }

    // Tier 2: exact full name match
    if (!match) {
      for (const a of agentsQ.data) {
        const aName = a.name.toLowerCase().trim();
        if (names.some((n) => n === aName)) {
          match = a;
          break;
        }
      }
    }

    // Tier 3: First name + Last initial match (e.g. "Tyler p" vs "Tyler Paul")
    if (!match) {
      for (const cn of names) {
        const parts = cn.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
          const first = parts[0];
          const lastInit = parts[parts.length - 1][0];
          for (const a of agentsQ.data) {
            const aParts = a.name.toLowerCase().trim().split(/\s+/).filter(Boolean);
            if (
              aParts.length >= 2 &&
              aParts[0] === first &&
              aParts[aParts.length - 1][0] === lastInit
            ) {
              match = a;
              break;
            }
          }
        }
        if (match) break;
      }
    }

    // Tier 4: Email prefix / username match (e.g. "tyler.p" in tyler.p@mattsmithrealestategroup.com matches Tyler Paul)
    if (!match) {
      for (const em of emails) {
        const prefix = em.split("@")[0].replace(/[^a-z0-9]/g, "");
        for (const a of agentsQ.data) {
          const cleaned = a.name.toLowerCase().replace(/[^a-z0-9]/g, "");
          if (
            (prefix.length >= 4 && cleaned.startsWith(prefix)) ||
            (cleaned.length >= 4 && prefix.startsWith(cleaned)) ||
            (prefix.startsWith("tyler") && cleaned.startsWith("tyler"))
          ) {
            match = a;
            break;
          }
        }
        if (match) break;
      }
    }

    // Tier 5: First name match if unique in roster
    if (!match) {
      for (const cn of names) {
        const first = cn.split(/\s+/)[0];
        if (first && first.length >= 3) {
          const candidates = agentsQ.data.filter(
            (a: any) => a.name.toLowerCase().trim().split(/\s+/)[0] === first,
          );
          if (candidates.length === 1) {
            match = candidates[0];
            break;
          }
        }
      }
    }

    if (match) {
      setSelectedAgent(match.id);
      return;
    }

    // Fallback to localStorage if no signed-in match was made
    if (!selectedAgent) {
      const saved = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
      if (saved && agentsQ.data.some((a: any) => a.id === saved)) {
        setSelectedAgent(saved);
      }
    }
  }, [loggedInAgent, authUser, agentsQ.data, selectedAgent]);

  // Persist selectedAgent
  useEffect(() => {
    if (selectedAgent && typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, selectedAgent);
    }
  }, [selectedAgent]);

  const agentsByOffice = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const a of agentsQ.data ?? []) {
      const office = OFFICE_NAMES[a.office] ?? "Other";
      groups.set(office, [...(groups.get(office) ?? []), a]);
    }
    return [...groups];
  }, [agentsQ.data]);

  const listQ = useQuery({
    queryKey: ["pub-availability-for", selectedAgent],
    queryFn: () => listForAgent({ data: { agent_id: selectedAgent } }),
    enabled: !!selectedAgent,
  });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [isSingleDay, setIsSingleDay] = useState(false);
  const [note, setNote] = useState<string>("");

  function openNew(defaultStart?: string, defaultEnd?: string) {
    setEditing(null);
    setStart(defaultStart || "");
    setEnd(defaultEnd || defaultStart || "");
    setIsSingleDay(!!defaultStart && defaultStart === defaultEnd);
    setNote("");
    setOpen(true);
  }

  function openEdit(row: any) {
    setEditing(row);
    setStart(row.date_start);
    setEnd(row.date_end);
    setIsSingleDay(row.date_start === row.date_end);
    setNote(row.note ?? "");
    setOpen(true);
  }

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!selectedAgent) throw new Error("Select your name first");
      if (!start) throw new Error("Start date is required");
      const effectiveEnd = isSingleDay ? start : end;
      if (!effectiveEnd) throw new Error("End date is required");
      if (effectiveEnd < start) throw new Error("End date cannot be earlier than start date");

      await save({
        data: {
          id: editing?.id,
          agent_id: selectedAgent,
          date_start: start,
          date_end: effectiveEnd,
          reason: null,
          note: note.trim() || null,
        },
      });
    },
    onSuccess: () => {
      toast.success(editing ? "Time off updated" : "Time off requested");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["pub-availability-for", selectedAgent] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to save"),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Time off deleted");
      qc.invalidateQueries({ queryKey: ["pub-availability-for", selectedAgent] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to delete"),
  });

  const daysOff = useMemo(() => {
    const days = new Map<string, any>();
    for (const item of listQ.data ?? []) {
      const end = parseISO(item.date_end);
      for (let day = parseISO(item.date_start); day <= end; day = addDays(day, 1)) {
        days.set(format(day, "yyyy-MM-dd"), item);
      }
    }
    return days;
  }, [listQ.data]);

  const calendarDays = eachDayOfInterval({ start: month, end: endOfMonth(month) });
  const requests = listQ.data ?? [];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <AgentHeader title="Duty day time off" width="max-w-3xl" />
      <main className="mx-auto max-w-3xl px-4 pb-[max(4rem,env(safe-area-inset-bottom))] pt-8 sm:px-6">
        <AgentIntro title="When can't you take duty?">
          Pick the days you need off and Client Care will schedule around them.
        </AgentIntro>

        <div className="mt-6 max-w-sm space-y-1.5">
          <Label htmlFor="agent-select">Your name</Label>
          <Select
            value={selectedAgent}
            onValueChange={(val) => {
              userChangedManual.current = true;
              setSelectedAgent(val);
            }}
          >
            <SelectTrigger id="agent-select" className="h-11">
              <SelectValue
                placeholder={agentsQ.isLoading ? "Loading names…" : "Choose your name"}
              />
            </SelectTrigger>
            <SelectContent>
              {agentsByOffice.map(([office, agents]) => (
                <SelectGroup key={office}>
                  <SelectLabel>{office}</SelectLabel>
                  {agents.map((a: any) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          {agentsQ.isError && (
            <p role="alert" className="text-sm text-danger">
              The names didn't load. Refresh the page to try again.
            </p>
          )}
        </div>

        {selectedAgent && (
          <>
            <section className="mt-10">
              <div className="mb-3 flex items-center gap-1">
                <h2 className="mr-auto text-lg font-semibold">{monthName}</h2>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Previous month"
                  disabled={month <= startOfMonth(new Date())}
                  onClick={() => setMonth(addMonths(month, -1))}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Next month"
                  onClick={() => setMonth(addMonths(month, 1))}
                >
                  <ChevronRight />
                </Button>
              </div>

              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                  <div key={d} className="pb-1 text-center text-sm text-muted-foreground">
                    {d}
                  </div>
                ))}
                {calendarDays.map((day, i) => {
                  const key = format(day, "yyyy-MM-dd");
                  const off = daysOff.get(key);
                  const past = day < startOfToday();
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={past && !off}
                      style={i === 0 ? { gridColumnStart: getDay(day) + 1 } : undefined}
                      onClick={() => (off ? openEdit(off) : openNew(key, key))}
                      aria-label={`${format(day, "EEEE, MMMM d")}${off ? ", off" : ""}`}
                      className={cn(
                        "flex h-13 cursor-pointer flex-col items-center justify-center rounded-md text-sm tabular-nums transition-[background-color,scale] active:scale-[0.97] disabled:cursor-default disabled:text-text-muted disabled:active:scale-100 sm:h-16",
                        off
                          ? "bg-primary font-semibold text-primary-foreground hover:bg-primary-hover"
                          : "bg-surface-2 enabled:hover:bg-surface-3",
                      )}
                    >
                      {format(day, "d")}
                      {off && <span className="text-xs font-normal">Off</span>}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="mt-10">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Your time off</h2>
                <Button variant="outline" onClick={() => openNew()}>
                  <Plus aria-hidden /> Add dates
                </Button>
              </div>
              {listQ.isLoading ? (
                <div className="mt-3 space-y-2" role="status" aria-label="Loading">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : requests.length === 0 ? (
                <p className="mt-2 text-sm text-text-secondary">
                  Nothing yet. Tap a day in the calendar to ask for it off.
                </p>
              ) : (
                <ul className="stagger-rows mt-2 divide-y divide-border-subtle">
                  {requests.map((row: any) => {
                    const s = parseISO(row.date_start);
                    const e = parseISO(row.date_end);
                    const count = differenceInCalendarDays(e, s) + 1;
                    return (
                      <li key={row.id} className="flex items-center gap-2 py-2.5">
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="font-medium">
                            {format(s, "EEE, MMM d")}
                            {count > 1 && ` to ${format(e, "EEE, MMM d")}`}
                            {count > 1 && (
                              <span className="font-normal text-muted-foreground">
                                {" "}
                                ({count} days)
                              </span>
                            )}
                          </p>
                          {row.note && <p className="truncate text-muted-foreground">{row.note}</p>}
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Edit dates"
                          onClick={() => openEdit(row)}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete dates"
                          onClick={async () => {
                            if (await confirmAction("Delete this time off?")) delMut.mutate(row.id);
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </main>

      {/* Add / Edit Time Off Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit time off" : "Ask for time off"}</DialogTitle>
          </DialogHeader>
          <form
            id="time-off"
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="off-start">{isSingleDay ? "Day off" : "First day"}</Label>
                <Input
                  id="off-start"
                  type="date"
                  required
                  value={start}
                  onChange={(e) => {
                    setStart(e.target.value);
                    if (isSingleDay || end < e.target.value) setEnd(e.target.value);
                  }}
                  className="h-11"
                />
              </div>
              {!isSingleDay && (
                <div className="space-y-1.5">
                  <Label htmlFor="off-end">Last day</Label>
                  <Input
                    id="off-end"
                    type="date"
                    required
                    min={start}
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                    className="h-11"
                  />
                </div>
              )}
            </div>
            <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm">
              <Checkbox
                checked={!isSingleDay}
                onCheckedChange={(several) => {
                  setIsSingleDay(!several);
                  if (!several) setEnd(start);
                }}
              />
              More than one day
            </label>
            <div className="space-y-1.5">
              <Label htmlFor="off-note">
                Note <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="off-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="h-11"
              />
              <p className="text-sm text-muted-foreground">You don't need to give a reason.</p>
            </div>
          </form>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="time-off" disabled={saveMut.isPending}>
              {saveMut.isPending ? "Saving…" : editing ? "Save changes" : "Ask for time off"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
