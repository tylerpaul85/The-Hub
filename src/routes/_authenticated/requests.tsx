import { formatDay } from "@/lib/dates";
import { createFileRoute } from "@tanstack/react-router";
import { CopyButton } from "@/components/copy-button";
import { Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { SegmentedControl } from "@/components/segmented-control";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { format } from "date-fns";
import { Check, X, FileText, ExternalLink, Trash2 } from "lucide-react";
import { confirmAction } from "@/components/confirm-action";

export const Route = createFileRoute("/_authenticated/requests")({
  component: RequestsInbox,
  head: () => ({ meta: [{ title: "Requests — MSREG Hub" }] }),
});

const sb = supabase as any;


type ClosingGift = {
  closing_date?: string | null;
  office_location?: string | null;
  office_location_other?: string | null;
  shirt_count?: number | null;
  shirt_sizes?: string[] | null;
} | null;

type Req = {
  id: string;
  agent_name: string;
  agent_email: string;
  request_types: string[];
  scope: "personal" | "listing";
  property_address: string | null;
  deadline: string | null;
  description: string;
  priority: "low" | "normal" | "high";
  copy_notes: string | null;
  file_urls: string[];
  status: "pending" | "approved" | "declined";
  decline_note: string | null;
  created_at: string;
  reviewed_at: string | null;
  closing_gift: ClosingGift;
  closing_gift_completed_at: string | null;
  closing_gift_completed_by: string | null;
  is_closing_gift_request_table_row?: boolean;
};

const priorityColor: Record<string, string> = {
  high: "bg-danger-subtle text-danger border-danger-line",
  normal: "bg-muted text-foreground border-border",
  low: "bg-muted text-muted-foreground border-border",
};

function safeFmtDate(d: string | null | undefined, fmtStr = "MMM d, p") {
  if (!d) return "—";
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return "—";
    return format(dt, fmtStr);
  } catch {
    return "—";
  }
}

function RequestsInbox() {
  const { isAdmin, user, roles } = useAuth();
  const isClientCare = roles?.includes("client_care");
  const isMarketing = roles?.includes("marketing_coordinator") || roles?.includes("admin") || isAdmin;
  const qc = useQueryClient();
  const [filter, setFilter] = useState<
    "all" | "pending" | "approved" | "declined" | "completed_gifts"
  >("pending");
  const [selected, setSelected] = useState<Req | null>(null);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineNote, setDeclineNote] = useState("");
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveTarget, setApproveTarget] = useState<"task" | "content" | "video">("task");
  const [taskOwner, setTaskOwner] = useState<string>("none");
  const [taskDueDate, setTaskDueDate] = useState<string>("");

  const { data: profiles = [] } = useQuery({
    queryKey: ["profiles-all"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("get_team_members");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: requests = [], isLoading } = useQuery<Req[]>({
    queryKey: ["marketing-requests"],
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    queryFn: async () => {
      // 1. Fetch marketing requests
      const { data: marketing, error: mErr } = await sb
        .from("marketing_requests")
        .select("*")
        .order("created_at", { ascending: false });
      if (mErr) throw mErr;

      // 2. Fetch closing gift requests
      const { data: closingGifts, error: cErr } = await sb
        .from("closing_gift_requests")
        .select("*")
        .order("created_at", { ascending: false });
      if (cErr) throw cErr;

      // 3. Map closing gift requests to standard Req shape
      const mappedGifts = (closingGifts || []).map((r: any) => {
        const shirtsArr = Array.isArray(r.shirts) ? r.shirts : [];
        return {
          id: r.id,
          agent_name: r.agent_name || "Unknown Agent",
          agent_email: "—",
          request_types: ["Closing Gift"],
          scope: "personal" as const,
          property_address: r.closing_location ?? null,
          deadline: r.closing_date ?? null,
          description:
            r.comments ||
            `Request for closing gift shirts for client ${r.client_first_name || ""} ${r.client_last_name || ""}.`.trim(),
          priority: "normal" as const,
          copy_notes: null,
          file_urls: [],
          status: (r.status === "pending" ? "pending" : "approved") as any,
          decline_note: null,
          created_at: r.created_at || new Date().toISOString(),
          reviewed_at: r.created_at ?? null,
          closing_gift: {
            closing_date: r.closing_date ?? null,
            office_location: r.closing_location ?? null,
            shirt_count: shirtsArr.length,
            shirt_sizes: shirtsArr.map((s: any) => `${s?.size || ""} (${s?.color || ""})`),
          },
          closing_gift_completed_at:
            r.status === "completed" || r.status === "fulfilled" ? r.created_at : null,
          closing_gift_completed_by: null,
          is_closing_gift_request_table_row: true,
        };
      });

      // 4. Merge and sort by created_at descending
      const merged = [...(marketing || []), ...mappedGifts];
      merged.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      return merged as Req[];
    },
  });

  // Realtime subscription to receive new incoming requests instantly
  useEffect(() => {
    const channel = supabase
      .channel("requests-realtime-sub")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "marketing_requests" },
        () => {
          qc.invalidateQueries({ queryKey: ["marketing-requests"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "closing_gift_requests" },
        () => {
          qc.invalidateQueries({ queryKey: ["marketing-requests"] });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc]);

  const deleteReq = useMutation({
    mutationFn: async (req: Req) => {
      if (req.is_closing_gift_request_table_row) {
        const { error } = await sb.from("closing_gift_requests").delete().eq("id", req.id);
        if (error) throw error;
      } else {
        const { error } = await sb.from("marketing_requests").delete().eq("id", req.id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Request deleted");
      qc.invalidateQueries({ queryKey: ["marketing-requests"] });
      setSelected(null);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const pendingCount = requests.filter((r) => r.status === "pending" && !r.closing_gift_completed_at).length;
  const approvedCount = requests.filter((r) => r.status === "approved" && !r.closing_gift_completed_at).length;
  const declinedCount = requests.filter((r) => r.status === "declined" && !r.closing_gift_completed_at).length;
  const giftCompletedCount = requests.filter((r) => !!r.closing_gift_completed_at).length;
  const activeAllCount = requests.filter((r) => !r.closing_gift_completed_at).length;

  const filtered = requests.filter((r) => {
    if (filter === "completed_gifts") return !!r.closing_gift_completed_at;
    // Active views exclude completed closing gifts
    if (r.closing_gift_completed_at) return false;
    if (filter === "all") return true;
    return r.status === filter;
  });

  const completeGift = useMutation({
    mutationFn: async (id: string) => {
      const isTableReq = requests.find((r) => r.id === id)?.is_closing_gift_request_table_row;
      if (isTableReq) {
        const { error } = await sb
          .from("closing_gift_requests")
          .update({ status: "completed" })
          .eq("id", id);
        if (error) throw error;
      } else {
        const { error } = await sb
          .from("marketing_requests")
          .update({
            closing_gift_completed_at: new Date().toISOString(),
            closing_gift_completed_by: user?.id ?? null,
          })
          .eq("id", id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Closing gift marked completed");
      qc.invalidateQueries({ queryKey: ["marketing-requests"] });
      qc.invalidateQueries({ queryKey: ["client-care-closing-gifts"] });
      setSelected(null);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const reopenGift = useMutation({
    mutationFn: async (id: string) => {
      const isTableReq = requests.find((r) => r.id === id)?.is_closing_gift_request_table_row;
      if (isTableReq) {
        const { error } = await sb
          .from("closing_gift_requests")
          .update({ status: "pending" })
          .eq("id", id);
        if (error) throw error;
      } else {
        const { error } = await sb
          .from("marketing_requests")
          .update({ closing_gift_completed_at: null, closing_gift_completed_by: null })
          .eq("id", id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Reopened");
      qc.invalidateQueries({ queryKey: ["marketing-requests"] });
      qc.invalidateQueries({ queryKey: ["client-care-closing-gifts"] });
      setSelected(null);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const decline = useMutation({
    mutationFn: async ({ id, note }: { id: string; note: string }) => {
      const { error } = await sb
        .from("marketing_requests")
        .update({
          status: "declined",
          decline_note: note,
          reviewed_by: user?.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Request declined");
      qc.invalidateQueries({ queryKey: ["marketing-requests"] });
      setDeclineOpen(false);
      setSelected(null);
      setDeclineNote("");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const approve = useMutation({
    mutationFn: async ({
      req,
      target,
      owner,
      dueDate,
    }: {
      req: Req;
      target: "task" | "content" | "video";
      owner: string | null;
      dueDate: string | null;
    }) => {
      let converted_content_id: string | null = null;
      let converted_video_id: string | null = null;
      let converted_task_id: string | null = null;
      const title = `[Request] ${req.request_types.join(", ")} — ${req.agent_name}`;
      const cg = req.closing_gift;
      const closingGiftBlock = cg
        ? `\n\nClosing Gift Package:\n- Closing date: ${cg.closing_date ?? "—"}\n- Office: ${cg.office_location ?? "—"}\n- Shirts (${cg.shirt_count ?? 0}): ${(cg.shirt_sizes ?? []).join(", ") || "—"}`
        : "";
      const notes = [
        req.description,
        req.copy_notes ? `\n\nCopy/messaging:\n${req.copy_notes}` : "",
        req.property_address ? `\n\nProperty: ${req.property_address}` : "",
        closingGiftBlock,
        `\n\nFrom: ${req.agent_name} <${req.agent_email}>`,
      ].join("");
      if (target === "task") {
        const { data, error } = await sb
          .from("tasks")
          .insert({
            title,
            owner,
            due_date: dueDate || req.deadline || null,
            priority: req.priority,
            description: notes,
            originating_request_id: req.id,
            agent_name: req.agent_name,
            agent_email: req.agent_email,
            attached_request_files: req.file_urls,
            created_by: user?.id,
          })
          .select("id")
          .single();
        if (error) throw error;
        converted_task_id = data.id;
      } else if (target === "content") {
        const { data, error } = await sb
          .from("content_items")
          .insert({
            title,
            status: "draft",
            platforms: [],
            scheduled_at: req.deadline
              ? new Date(`${req.deadline.slice(0, 10)}T09:00:00`).toISOString()
              : new Date().toISOString(),
            target_publish_date: req.deadline ?? null,
            priority: req.priority,
            notes,
            created_by: user?.id,
          })
          .select("id")
          .single();
        if (error) throw error;
        converted_content_id = data.id;
      } else {
        const { data, error } = await sb
          .from("videos")
          .insert({
            title,
            stage: "ideation",
            priority: req.priority,
            estimated_publish_date: req.deadline ?? null,
            campaign_tag: req.request_types.join(", "),
            created_by: user?.id,
          })
          .select("id")
          .single();
        if (error) throw error;
        converted_video_id = data.id;
      }
      const { error: upErr } = await sb
        .from("marketing_requests")
        .update({
          status: "approved",
          reviewed_by: user?.id,
          reviewed_at: new Date().toISOString(),
          converted_content_id,
          converted_video_id,
          converted_task_id,
        })
        .eq("id", req.id);
      if (upErr) throw upErr;
    },
    onSuccess: () => {
      toast.success("Request approved and converted");
      qc.invalidateQueries({ queryKey: ["marketing-requests"] });
      setApproveOpen(false);
      setSelected(null);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const openFile = async (key: string) => {
    const { data, error } = await supabase.storage
      .from("marketing-request-uploads")
      .createSignedUrl(key, 600);
    if (error || !data) {
      toast.error("Could not open file");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Requests"
        description="What agents have asked marketing for. Open one to approve it or say no."
        actions={
          <>
            <CopyButton
              variant="outline"
              text={() => `${window.location.origin}/request`}
              label="Copy form link"
            />
            <Button asChild>
              <Link to="/request">New request</Link>
            </Button>
          </>
        }
      />

      <SegmentedControl
        className="mb-4"
        label="Request status"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "pending", label: "Pending", count: pendingCount },
          { value: "all", label: "All", count: activeAllCount },
          { value: "approved", label: "Approved", count: approvedCount },
          { value: "declined", label: "Declined", count: declinedCount },
          { value: "completed_gifts", label: "Finished gifts", count: giftCompletedCount },
        ]}
      />

      {isLoading ? (
        <div className="text-sm text-muted-foreground">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="text-sm text-muted-foreground text-center py-12 border border-dashed border-border rounded-lg">
          No requests in this view.
        </div>
      ) : (
        <div className="stagger-rows space-y-2">
          {filtered.map((r) => (
            <div
              key={r.id}
              className="relative rounded-lg border border-border bg-card p-4 transition-colors hover:border-text-muted"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* The ::after covers the row, so all of it opens the request. */}
                    <button
                      type="button"
                      onClick={() => setSelected(r)}
                      className="cursor-pointer text-left font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                    >
                      {r.agent_name}
                    </button>
                    <span className="text-xs text-muted-foreground">{r.agent_email}</span>
                    {r.priority === "high" && (
                      <Badge variant="outline" className={priorityColor[r.priority]}>
                        Rush
                      </Badge>
                    )}
                    {r.status !== "pending" && (
                      <Badge variant={r.status === "approved" ? "default" : "destructive"}>
                        {r.status === "approved" ? "Approved" : "Declined"}
                      </Badge>
                    )}
                    {r.closing_gift_completed_at && (
                      <Badge className="bg-success-subtle text-success border-success-line hover:bg-success-subtle">
                        Gift completed
                      </Badge>
                    )}
                  </div>
                  <div className="text-sm text-muted-foreground mt-1 truncate">
                    {r.request_types.join(", ")},{" "}
                    {r.scope === "listing" ? r.property_address : "Personal branding"}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-xs text-muted-foreground whitespace-nowrap">
                    {safeFmtDate(r.created_at, "MMM d, p")}
                  </div>
                  {(isAdmin || isClientCare || isMarketing) && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="relative z-[1] h-8 w-8 text-muted-foreground hover:text-danger hover:bg-danger-subtle transition-colors"
                      title="Delete request"
                      aria-label={`Delete request from ${r.agent_name}`}
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (await confirmAction(`Delete request from ${r.agent_name}?`)) {
                          deleteReq.mutate(r);
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.agent_name}'s request</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="flex flex-wrap gap-2">
                  {selected.request_types.map((t) => (
                    <Badge key={t} variant="secondary">
                      {t}
                    </Badge>
                  ))}
                  <Badge variant="outline" className={priorityColor[selected.priority]}>
                    {selected.priority === "high" ? "Rush" : selected.priority === "low" ? "Low priority" : "Normal priority"}
                  </Badge>
                </div>
                <Field label="Email">
                  <a href={`mailto:${selected.agent_email}`} className="text-accent underline">
                    {selected.agent_email}
                  </a>
                </Field>
                <Field label="Scope">
                  {selected.scope === "listing" ? "Listing / transaction" : "Personal branding"}
                </Field>
                {selected.property_address && (
                  <Field label="Property">{selected.property_address}</Field>
                )}
                {selected.deadline && (
                  <Field label="Deadline">{formatDay(selected.deadline, "MMMM d, yyyy")}</Field>
                )}
                <Field label="Description">
                  <p className="whitespace-pre-wrap">{selected.description}</p>
                </Field>
                {selected.copy_notes && (
                  <Field label="Copy / messaging">
                    <p className="whitespace-pre-wrap">{selected.copy_notes}</p>
                  </Field>
                )}
                {selected.closing_gift && (
                  <div className="rounded-md bg-accent-subtle p-3 space-y-2">
                    <div className="text-xs font-semibold text-accent">
                      Closing gift package
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <span className="text-muted-foreground">Closing date: </span>
                        {selected.closing_gift.closing_date
                          ? formatDay(selected.closing_gift.closing_date, "MMMM d, yyyy")
                          : "—"}
                      </div>
                      <div>
                        <span className="text-muted-foreground">Office: </span>
                        {selected.closing_gift.office_location ?? "—"}
                      </div>
                      <div>
                        <span className="text-muted-foreground">Shirts: </span>
                        {selected.closing_gift.shirt_count ?? 0}
                      </div>
                      <div className="col-span-2">
                        <span className="text-muted-foreground">Sizes: </span>
                        {(selected.closing_gift.shirt_sizes ?? [])
                          .map((s, i) => `Shirt ${i + 1}: ${s}`)
                          .join(" · ") || "—"}
                      </div>
                    </div>
                  </div>
                )}
                {selected.file_urls.length > 0 && (
                  <Field label="Attachments">
                    <div className="space-y-1">
                      {selected.file_urls.map((k) => {
                        const name = k.split("-").slice(1).join("-") || k;
                        return (
                          <button
                            key={k}
                            onClick={() => openFile(k)}
                            className="flex items-center gap-2 text-accent hover:underline"
                          >
                            <FileText className="h-4 w-4" /> {name}{" "}
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                )}
                <Field label="Submitted">{safeFmtDate(selected.created_at, "MMMM d, yyyy, h:mm a")}</Field>
                {selected.status === "declined" && selected.decline_note && (
                  <Field label="Decline note">
                    <p className="whitespace-pre-wrap text-danger">{selected.decline_note}</p>
                  </Field>
                )}
                {selected.closing_gift_completed_at && (
                  <div className="rounded-md bg-success-subtle p-3 text-sm">
                    <span className="font-semibold text-success">Closing gift completed</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {safeFmtDate(selected.closing_gift_completed_at, "PPP p")}
                    </span>
                  </div>
                )}
              </div>
              <DialogFooter className="gap-2 justify-between sm:justify-between w-full pt-4 mt-4">
                {(isAdmin || isClientCare || isMarketing) && (
                  <Button
                    variant="outline"
                    className="border-danger-line text-danger hover:bg-danger-subtle mr-auto"
                    disabled={deleteReq.isPending}
                    onClick={async () => {
                      if (await confirmAction(`Delete this request from ${selected.agent_name}?`)) {
                        deleteReq.mutate(selected);
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4 mr-1" /> Delete request
                  </Button>
                )}
                <div className="flex items-center gap-2 ml-auto">
                  {selected.closing_gift && (isAdmin || isClientCare) && (
                    <>
                      {selected.closing_gift_completed_at ? (
                        <Button
                          variant="outline"
                          className="border-border hover:bg-surface-2"
                          disabled={reopenGift.isPending}
                          onClick={() => reopenGift.mutate(selected.id)}
                        >
                          Reopen closing gift
                        </Button>
                      ) : (
                        <Button
                          className="bg-primary text-primary-foreground hover:bg-primary-hover"
                          disabled={completeGift.isPending}
                          onClick={() => completeGift.mutate(selected.id)}
                        >
                          <Check className="h-4 w-4 mr-1" /> Mark closing gift completed
                        </Button>
                      )}
                    </>
                  )}
                  {isAdmin && selected.status === "pending" && !selected.closing_gift && (
                    <>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setDeclineNote("");
                          setDeclineOpen(true);
                        }}
                      >
                        <X className="h-4 w-4 mr-1" /> Decline
                      </Button>
                      <Button
                        onClick={() => {
                          setApproveTarget("task");
                          setTaskOwner("none");
                          setTaskDueDate(selected.deadline ?? "");
                          setApproveOpen(true);
                        }}
                      >
                        <Check className="h-4 w-4 mr-1" /> Approve
                      </Button>
                    </>
                  )}
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={declineOpen} onOpenChange={setDeclineOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline request</DialogTitle>
          </DialogHeader>
          <Textarea
            placeholder="Reason for declining (will be emailed to the agent)..."
            value={declineNote}
            onChange={(e) => setDeclineNote(e.target.value)}
            rows={4}
            maxLength={1000}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeclineOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!declineNote.trim() || decline.isPending}
              onClick={() =>
                selected && decline.mutate({ id: selected.id, note: declineNote.trim() })
              }
            >
              Decline
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve & convert</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <div className="text-xs text-muted-foreground mb-1">
                Convert to
              </div>
              <Select value={approveTarget} onValueChange={(v) => setApproveTarget(v as any)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="task">Task (recommended)</SelectItem>
                  <SelectItem value="content">Content Calendar item</SelectItem>
                  <SelectItem value="video">Video Pipeline card</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {approveTarget === "task" && (
              <>
                <div>
                  <div className="text-xs text-muted-foreground mb-1">
                    Assign to
                  </div>
                  <Select value={taskOwner} onValueChange={setTaskOwner}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Unassigned</SelectItem>
                      {(profiles as any[]).map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {[p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground mb-1">
                    Due date
                  </div>
                  <Input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                  />
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={approve.isPending}
              onClick={() =>
                selected &&
                approve.mutate({
                  req: selected,
                  target: approveTarget,
                  owner: approveTarget === "task" && taskOwner !== "none" ? taskOwner : null,
                  dueDate: approveTarget === "task" ? taskDueDate || null : null,
                })
              }
            >
              Approve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground mb-1">{label}</div>
      <div>{children}</div>
    </div>
  );
}
