import { todayKey } from "@/lib/dates";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SegmentedControl } from "@/components/segmented-control";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from "date-fns";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  AlertTriangle,
  Archive,
  Download,
  Sparkles,
  Copy,
  X,
  Check,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import {
  DndContext,
  useDraggable,
  useDroppable,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { ContentItemForm } from "@/components/content-item-form";
import { CalendarListView } from "@/components/calendar-list-view";
import { useContentDetail } from "@/components/content-detail-provider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  HOURS,
  QUARTERS,
  STATUS_CLASS,
  STATUS_LABEL,
  PRIORITY_BORDER,
  BRAND_STYLES,
  findRecommendedOpenDay,
  isRepostContentItem,
  type ContentItem,
  type Status,
  type Brand,
} from "@/lib/content";
import { getHolidaysForDate, HOLIDAY_TYPE_CLASS } from "@/lib/holidays";
import { exportContentItems } from "@/lib/content-export";
import { CalendarAnalyzePanel } from "@/components/calendar-analyze-panel";
import { toast } from "sonner";

type ViewMode = "daily" | "weekly" | "monthly" | "list";

export const Route = createFileRoute("/_authenticated/calendar")({
  component: CalendarPage,
  head: () => ({ meta: [{ title: "Content calendar — MSREG Hub" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    prefillTitle: typeof s.prefillTitle === "string" ? s.prefillTitle : undefined,
    prefillThumb: typeof s.prefillThumb === "string" ? s.prefillThumb : undefined,
    prefillPlatforms: typeof s.prefillPlatforms === "string" ? s.prefillPlatforms : undefined,
    prefillNotes: typeof s.prefillNotes === "string" ? s.prefillNotes : undefined,
  }),
});

const slotId = (d: Date) => `slot|${d.toISOString()}`;
const parseSlot = (id: string) => new Date(id.split("|")[1]);

function CalendarPage() {
  const { canEditContent } = useAuth();
  const qc = useQueryClient();
  const detail = useContentDetail();
  const navigate = useNavigate({ from: "/calendar" });
  const search = Route.useSearch();
  const [view, setView] = useState<ViewMode>("weekly");
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [formOpen, setFormOpen] = useState(false);
  const [slotDate, setSlotDate] = useState<Date | null>(null);
  const [prefill, setPrefill] = useState<
    { title?: string; thumbnail_url?: string; platforms?: string[]; notes?: string } | undefined
  >();
  const [analyzeOpen, setAnalyzeOpen] = useState(false);
  const [brandFilter, setBrandFilter] = useState<"all" | Brand>("all");
  const [hideReposts, setHideReposts] = useState(false);
  const [showOnlyVideos, setShowOnlyVideos] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  // Refetch calendar when the tab regains focus (replaces firehose realtime on content_items).
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        qc.invalidateQueries({ queryKey: ["content-items"] });
      }
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [qc]);

  useEffect(() => {
    if (
      search.prefillTitle ||
      search.prefillThumb ||
      search.prefillPlatforms ||
      search.prefillNotes
    ) {
      setPrefill({
        title: search.prefillTitle,
        thumbnail_url: search.prefillThumb,
        platforms: search.prefillPlatforms
          ? search.prefillPlatforms.split(",").filter(Boolean)
          : undefined,
        notes: search.prefillNotes,
      });
      setSlotDate(new Date());
      setFormOpen(true);
      navigate({ search: {} as any, replace: true });
    }
  }, [
    search.prefillTitle,
    search.prefillThumb,
    search.prefillPlatforms,
    search.prefillNotes,
    navigate,
  ]);

  const range = useMemo(() => {
    if (view === "daily") return { start: startOfDay(cursor), end: addDays(startOfDay(cursor), 1) };
    if (view === "weekly") {
      const start = startOfWeek(cursor, { weekStartsOn: 0 });
      return { start, end: addDays(start, 7) };
    }
    const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 0 });
    const end = addDays(endOfWeek(endOfMonth(cursor), { weekStartsOn: 0 }), 1);
    return { start, end };
  }, [view, cursor]);

  const { data: items = [] } = useQuery({
    queryKey: ["content-items", range.start.toISOString(), range.end.toISOString()],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("content_items")
        .select("*")
        .gte("scheduled_at", range.start.toISOString())
        .lt("scheduled_at", range.end.toISOString())
        .order("scheduled_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as ContentItem[];
    },
  });

  const filteredItems = useMemo(
    () =>
      items.filter((it) => {
        if (brandFilter !== "all" && (it.brand ?? "PP") !== brandFilter) {
          return false;
        }
        if (hideReposts && isRepostContentItem(it)) {
          return false;
        }
        if (showOnlyVideos && it.post_type !== "video") {
          return false;
        }
        return true;
      }),
    [items, brandFilter, hideReposts, showOnlyVideos],
  );

  const reschedule = useMutation({
    mutationFn: async ({ id, newDate }: { id: string; newDate: Date }) => {
      const { error } = await (supabase as any)
        .from("content_items")
        .update({ scheduled_at: newDate.toISOString() })
        .eq("id", id);
      if (error) throw error;

      await (supabase as any)
        .from("listing_posts")
        .update({ scheduled_date: format(newDate, "yyyy-MM-dd") })
        .eq("calendar_entry_id", id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["content-items"] });
      qc.invalidateQueries({ queryKey: ["content-items-list"] });
      qc.invalidateQueries({ queryKey: ["listing-posts"] });
      toast.success("Rescheduled");
    },
    onError: (e: any) => toast.error(e.message ?? "Update failed"),
  });

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId],
  );

  const duplicate = useMutation({
    mutationFn: async (src: ContentItem) => {
      const payload: any = {
        title: src.title,
        caption: src.caption ?? null,
        platforms: src.platforms ?? [],
        status: src.status,
        scheduled_at: src.scheduled_at,
        link: (src as any).link ?? null,
        priority: src.priority,
        notes: (src as any).notes ?? null,
        thumbnail_url: src.thumbnail_url ?? null,
        target_publish_date: (src as any).target_publish_date ?? null,
        created_by: (src as any).created_by ?? null,
        brand: src.brand ?? "PP",
      };
      const { data, error } = await (supabase as any)
        .from("content_items")
        .insert(payload)
        .select("id")
        .single();
      if (error) throw error;
      return data?.id as string | undefined;
    },
    onSuccess: (newId) => {
      qc.invalidateQueries({ queryKey: ["content-items"] });
      if (newId) setSelectedId(newId);
      toast.success("Duplicated — drag to reschedule");
    },
    onError: (e: any) => toast.error(e.message ?? "Duplicate failed"),
  });

  const handleDragEnd = (e: DragEndEvent) => {
    if (!canEditContent) return;
    const id = e.active.id as string;
    const overId = e.over?.id as string | undefined;
    if (!overId || !overId.startsWith("slot|")) return;
    const newDate = parseSlot(overId);
    const item = items.find((i) => i.id === id);
    if (!item) return;
    // preserve nothing - snap exactly to slot
    if (new Date(item.scheduled_at).getTime() === newDate.getTime()) return;
    reschedule.mutate({ id, newDate });
  };

  const goPrev = () =>
    setCursor((c) =>
      view === "daily" ? addDays(c, -1) : view === "weekly" ? subWeeks(c, 1) : subMonths(c, 1),
    );
  const goNext = () =>
    setCursor((c) =>
      view === "daily" ? addDays(c, 1) : view === "weekly" ? addWeeks(c, 1) : addMonths(c, 1),
    );
  const goToday = () => setCursor(startOfDay(new Date()));

  const openSlot = (d: Date) => {
    if (!canEditContent) return;
    setSlotDate(d);
    setFormOpen(true);
  };

  const title =
    view === "monthly"
      ? format(cursor, "MMMM yyyy")
      : view === "weekly"
        ? `${format(range.start, "MMM d")} – ${format(addDays(range.end, -1), "MMM d, yyyy")}`
        : format(cursor, "EEEE, MMMM d, yyyy");

  const { data: exportProfiles = [] } = useQuery({
    queryKey: ["profiles-min"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("profiles")
        .select("id, first_name, last_name, email");
      if (error) throw error;
      return (data ?? []) as {
        id: string;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
      }[];
    },
  });

  const handleExport = (currentView: ViewMode, currentItems: ContentItem[]) => {
    if (currentView === "list") {
      window.dispatchEvent(new CustomEvent("msreg-export-calendar-list"));
      return;
    }
    exportContentItems(currentItems, exportProfiles);
  };

  return (
    <div className="p-3 sm:p-4 lg:p-6 max-w-[1600px] mx-auto h-[calc(100vh-64px)] flex flex-col gap-4">
      <header className="flex flex-col gap-3 shrink-0">
        <PageHeader
          title="Content calendar"
          description="Drag a post to move it to another day or time."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => handleExport(view, filteredItems)} className="h-9 border-border">
                <Download className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Export</span>
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAnalyzeOpen(true)} className="h-9 border-border">
                <Sparkles className="h-4 w-4 sm:mr-1.5 text-muted-foreground" />
                <span className="hidden sm:inline">Analyze</span>
              </Button>
              <Button asChild size="sm" variant="outline" className="h-9 border-border">
                <Link to="/archive">
                  <Archive className="h-4 w-4 sm:mr-1.5" />
                  <span className="hidden sm:inline">Archive</span>
                </Link>
              </Button>
              {canEditContent && (
                <Button
                  size="sm"
                  className="bg-primary text-primary-foreground font-semibold hover:bg-primary-hover h-9"
                  onClick={() => openSlot(new Date())}
                >
                  <Plus className="h-4 w-4 sm:mr-1.5" /> <span className="hidden sm:inline">New post</span>
                </Button>
              )}
            </div>
          }
        />

        {/* Visual Timeline Bar / Filter Row */}
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div className="flex items-center gap-3 flex-wrap">
            {view !== "list" && (
              <div className="flex items-center gap-1 bg-surface-2 rounded-md px-1.5 py-0.5">
                <Button size="icon" variant="ghost" onClick={goPrev} className="h-7 w-7 hover:bg-card">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button size="sm" variant="ghost" onClick={goToday} className="h-7 font-medium text-sm hover:bg-card rounded-md px-3">
                  {title}
                </Button>
                <Button size="icon" variant="ghost" onClick={goNext} className="h-7 w-7 hover:bg-card">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
            <SegmentedControl
              label="Calendar view"
              value={view}
              onChange={setView}
              options={[
                { value: "list", label: "List" },
                { value: "daily", label: "Day" },
                { value: "weekly", label: "Week" },
                { value: "monthly", label: "Month" },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:gap-4 lg:ml-auto">
            <div className="flex items-center gap-2">
              <Checkbox
                id="hide-reposts-check"
                checked={hideReposts}
                onCheckedChange={(checked) => setHideReposts(!!checked)}
              />
              <label htmlFor="hide-reposts-check" className="text-xs font-medium cursor-pointer text-muted-foreground hover:text-foreground">
                Hide reposts
              </label>
            </div>
            
            <div className="flex items-center gap-2">
              <Checkbox
                id="show-only-videos-check"
                checked={showOnlyVideos}
                onCheckedChange={(checked) => setShowOnlyVideos(!!checked)}
              />
              <label htmlFor="show-only-videos-check" className="text-xs font-medium cursor-pointer text-muted-foreground hover:text-foreground">
                Videos only
              </label>
            </div>

            <SegmentedControl
              label="Brand"
              value={brandFilter}
              onChange={setBrandFilter}
              options={(["all", "LOZ", "PP", "AON", "MSREG ALL"] as const).map((b) => ({
                value: b,
                label: b === "all" ? "All brands" : b === "MSREG ALL" ? "MSREG" : b,
              }))}
            />
          </div>
        </div>
      </header>

      {view === "list" ? (
        <div className="flex-1 overflow-y-auto min-h-0 relative">
          <CalendarListView
            brandFilter={brandFilter}
            hideReposts={hideReposts}
            showOnlyVideos={showOnlyVideos}
          />
        </div>
      ) : (
        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div
            className="flex-1 bg-card border border-border rounded-lg overflow-hidden min-h-0 flex flex-col relative"
            onClick={() => setSelectedId(null)}
          >
            {view === "daily" && (
              <DailyView
                day={cursor}
                items={filteredItems}
                onSlotClick={openSlot}
                onItemClick={detail.open}
                draggable={canEditContent}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            )}
            {view === "weekly" && (
              <WeeklyView
                start={range.start}
                items={filteredItems}
                onSlotClick={openSlot}
                onItemClick={detail.open}
                draggable={canEditContent}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            )}
            {view === "monthly" && (
              <MonthlyView
                cursor={cursor}
                start={range.start}
                end={range.end}
                items={filteredItems}
                onDayClick={openSlot}
                onItemClick={detail.open}
                onReschedule={(id: string, newDate: Date) => reschedule.mutate({ id, newDate })}
                draggable={canEditContent}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            )}
          </div>
        </DndContext>
      )}

      {selectedItem && canEditContent && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-primary text-primary-foreground border border-border shadow-overlay rounded-full pl-4 pr-2 py-2">
          <span className="text-xs font-medium truncate max-w-[200px]">{selectedItem.title}</span>
          <span className="text-xs opacity-70">selected</span>
          <Button
            size="sm"
            className="bg-primary text-gold-foreground hover:bg-primary-hover h-8 rounded-full"
            disabled={duplicate.isPending}
            onClick={() => duplicate.mutate(selectedItem)}
          >
            <Copy className="h-3.5 w-3.5 mr-1" /> Duplicate
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 w-8 p-0 rounded-full hover:bg-white/10"
            onClick={() => setSelectedId(null)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {formOpen && (
        <ContentItemForm
          key={slotDate?.toISOString() ?? "new"}
          open={formOpen}
          onOpenChange={(o) => {
            setFormOpen(o);
            if (!o) setPrefill(undefined);
          }}
          initialDate={slotDate}
          initial={prefill}
        />
      )}

      <CalendarAnalyzePanel
        open={analyzeOpen}
        onOpenChange={setAnalyzeOpen}
        weekRange={{
          start: startOfWeek(cursor, { weekStartsOn: 0 }),
          end: addDays(startOfWeek(cursor, { weekStartsOn: 0 }), 7),
        }}
        monthRange={{
          start: startOfWeek(startOfMonth(cursor), { weekStartsOn: 0 }),
          end: addDays(endOfWeek(endOfMonth(cursor), { weekStartsOn: 0 }), 1),
        }}
        fetchItems={async (start, end) => {
          const { data, error } = await (supabase as any)
            .from("content_items")
            .select("*")
            .gte("scheduled_at", start.toISOString())
            .lt("scheduled_at", end.toISOString())
            .order("scheduled_at", { ascending: true });
          if (error) throw error;
          return (data ?? []) as ContentItem[];
        }}
        onCreatePost={(date) => {
          setAnalyzeOpen(false);
          setSlotDate(date);
          setFormOpen(true);
        }}
      />
    </div>
  );
}

function ContentCard({
  item,
  onClick,
  draggable,
  selected,
  onSelect,
  showTime = true,
}: {
  item: ContentItem;
  onClick: () => void;
  draggable: boolean;
  selected?: boolean;
  onSelect?: (id: string) => void;
  showTime?: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging, transform } = useDraggable({
    id: item.id,
    disabled: !draggable,
  });
  const targetMissed =
    item.target_publish_date &&
    item.target_publish_date.slice(0, 10) < todayKey() &&
    item.status !== "published";
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 50 }
    : undefined;
  const scheduledTime = item.scheduled_at ? format(new Date(item.scheduled_at), "h:mm a") : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "relative w-full text-left bg-background hover:bg-surface-2 rounded-lg p-2 text-xs leading-snug border border-border cursor-pointer transition-colors space-y-1.5",
        PRIORITY_BORDER[item.priority],
        isDragging && "z-50 shadow-overlay transition-none",
        draggable && "cursor-grab active:cursor-grabbing",
        selected && "ring-2 ring-accent border-accent",
      )}
    >
      {onSelect && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(selected ? "" : item.id);
          }}
          title={selected ? "Deselect" : "Select"}
          className={cn(
            "absolute top-1.5 right-1.5 h-4 w-4 rounded-full border flex items-center justify-center transition-colors z-10",
            selected
              ? "bg-primary border-accent text-gold-foreground"
              : "bg-background border-border hover:border-text-muted text-muted-foreground",
          )}
        >
          {selected ? (
            <Check className="h-2.5 w-2.5" />
          ) : (
            <span className="block h-1.5 w-1.5 rounded-full bg-current opacity-40" />
          )}
        </button>
      )}

      {/* Header Row: Brand, Time badge, Missed Indicator */}
      <div className="flex items-center gap-1.5 flex-wrap pr-4">
        <span
          className={cn(
            "text-xs font-semibold px-1.5 py-0.5 rounded border shrink-0",
            BRAND_STYLES[(item.brand ?? "PP") as Brand],
          )}
        >
          {item.brand ?? "PP"}
        </span>
        {item.post_type === "video" && (
          <span className="text-xs font-semibold text-danger bg-danger-subtle px-1.5 py-0.5 rounded shrink-0">
            🎥 VIDEO
          </span>
        )}
        {showTime && scheduledTime && (
          <span className="text-xs tabular-nums font-semibold text-warning dark:text-warning bg-warning-subtle px-1.5 py-0.5 rounded shrink-0">
            {scheduledTime}
          </span>
        )}
        {targetMissed && <AlertTriangle className="h-3.5 w-3.5 text-danger flex-shrink-0" />}
      </div>

      {/* Title & Thumbnail */}
      <div className="flex items-start gap-2">
        {item.thumbnail_url && (
          <img
            src={item.thumbnail_url}
            alt=""
            className="h-9 w-9 rounded-md object-cover flex-shrink-0 border border-border"
          />
        )}
        <div className="font-semibold text-foreground text-xs leading-snug line-clamp-2 min-w-0 flex-1">
          {item.title}
        </div>
      </div>

      {/* Badges Row: Status & Platforms */}
      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
        <span
          className={cn(
            "px-1.5 py-0.5 rounded border text-xs font-medium",
            STATUS_CLASS[item.status as Status],
          )}
        >
          {STATUS_LABEL[item.status as Status]}
        </span>
        {(item.platforms || []).slice(0, 3).map((p) => (
          <span
            key={p}
            className="text-xs font-medium text-muted-foreground bg-muted px-1 py-0.5 rounded border border-border"
          >
            {p}
          </span>
        ))}
      </div>
    </div>
  );
}

function DropSlot({
  date,
  children,
  onSlotClick,
  hasItems,
}: {
  date: Date;
  children?: React.ReactNode;
  onSlotClick: (d: Date) => void;
  hasItems?: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: slotId(date) });
  const mins = date.getMinutes();
  const isHour = mins === 0;
  const isHalfHour = mins === 30;

  return (
    <div
      ref={setNodeRef}
      onClick={(e) => {
        e.stopPropagation();
        onSlotClick(date);
      }}
      title={format(date, "EEE MMM d · h:mm a")}
      className={cn(
        "px-1 py-0.5 min-h-[22px] transition-colors cursor-pointer group/slot relative rounded-sm",
        isHour
          ? "border-t-2 border-border dark:border-border"
          : isHalfHour
            ? "border-t border-border"
            : "border-t border-border border-dashed",
        "hover:bg-surface-2 hover:ring-1 hover:ring-accent",
        isOver && "bg-accent-subtle ring-accent",
      )}
    >
      {!hasItems && (
        <div className="opacity-0 group-hover/slot:opacity-100 flex items-center justify-between text-xs tabular-nums text-accent font-semibold px-1.5 pointer-events-none select-none">
          <span>+ {format(date, "h:mm a")}</span>
        </div>
      )}
      {children}
    </div>
  );
}

function HolidayBanner({ date, className }: { date: Date; className?: string }) {
  const holidays = getHolidaysForDate(date);
  if (holidays.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap gap-1 px-1.5 py-1 border-t border-border", className)}>
      {holidays.map((h, i) => (
        <span
          key={i}
          title={h.name}
          className={cn(
            "text-xs leading-tight font-medium px-1.5 py-0.5 rounded border truncate max-w-full",
            HOLIDAY_TYPE_CLASS[h.type],
          )}
        >
          {h.name}
        </span>
      ))}
    </div>
  );
}

function DailyView({ day, items, onSlotClick, onItemClick, draggable, selectedId, onSelect }: any) {
  return (
    <div className="overflow-auto max-h-[calc(100vh-210px)] relative">
      <div className="grid" style={{ gridTemplateColumns: "72px 1fr" }}>
        <div className="sticky top-0 left-0 z-30 bg-sidebar border-b-2 border-r-2 border-border px-2.5 py-3 text-xs font-semibold text-foreground select-none">
          Time
        </div>
        <div className="sticky top-0 z-20 bg-sidebar border-b-2 border-border text-xs font-semibold p-3">
          <div className="text-base font-semibold text-foreground">
            {format(day, "EEEE, MMMM d, yyyy")}
          </div>
          <HolidayBanner date={day} />
        </div>

        {HOURS.map((h) => (
          <div key={h} className="contents">
            <div className="sticky left-0 z-20 bg-sidebar border-r-2 border-t-2 border-border dark:border-border px-2.5 py-2 text-right text-xs font-semibold text-foreground flex items-start justify-end select-none min-h-[76px]">
              {format(new Date(2000, 0, 1, h), "h a")}
            </div>

            <div className="border-l border-border min-h-[76px] p-1 flex flex-col justify-between hover:bg-surface-2 transition-colors">
              {QUARTERS.map((q) => {
                const slot = new Date(day);
                slot.setHours(h, q, 0, 0);
                const slotItems = items.filter((it: ContentItem) => {
                  const itd = new Date(it.scheduled_at);
                  return (
                    isSameDay(itd, day) &&
                    itd.getHours() === h &&
                    Math.floor(itd.getMinutes() / 15) * 15 === q
                  );
                });
                return (
                  <DropSlot
                    key={q}
                    date={slot}
                    onSlotClick={onSlotClick}
                    hasItems={slotItems.length > 0}
                  >
                    <div className="space-y-1.5">
                      {slotItems.map((it: ContentItem) => (
                        <ContentCard
                          key={it.id}
                          item={it}
                          draggable={draggable}
                          onClick={() => onItemClick(it.id)}
                          selected={selectedId === it.id}
                          onSelect={onSelect}
                        />
                      ))}
                    </div>
                  </DropSlot>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function WeeklyView({
  start,
  items,
  onSlotClick,
  onItemClick,
  draggable,
  selectedId,
  onSelect,
}: any) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="overflow-auto max-h-[calc(100vh-210px)] relative">
      <div
        className="grid min-w-[1542px]"
        style={{ gridTemplateColumns: "72px repeat(7, minmax(210px, 1fr))" }}
      >
        <div className="sticky top-0 left-0 z-30 bg-sidebar border-b-2 border-r-2 border-border px-2.5 py-3 text-xs font-semibold text-foreground select-none">
          Time
        </div>
        {days.map((d) => (
          <div
            key={d.toISOString()}
            className={cn(
              "sticky top-0 z-20 bg-sidebar border-b-2 border-l border-border text-xs font-semibold text-center py-2 px-2",
              isSameDay(d, new Date()) && "text-accent bg-accent-subtle",
            )}
          >
            <div className="text-xs text-muted-foreground">
              {format(d, "EEE")}
            </div>
            <div className="text-lg font-semibold leading-tight text-foreground">{format(d, "d")}</div>
            <HolidayBanner date={d} className="justify-center" />
          </div>
        ))}

        {HOURS.map((h) => (
          <div key={h} className="contents">
            <div className="sticky left-0 z-20 bg-sidebar border-r-2 border-t-2 border-border dark:border-border px-2.5 py-2 text-right text-xs font-semibold text-foreground flex items-start justify-end select-none min-h-[76px]">
              {format(new Date(2000, 0, 1, h), "h a")}
            </div>

            {days.map((d) => {
              return (
                <div
                  key={d.toISOString() + h}
                  className="border-l border-border min-h-[76px] p-1 flex flex-col justify-between hover:bg-surface-2 transition-colors"
                >
                  {QUARTERS.map((q) => {
                    const slot = new Date(d);
                    slot.setHours(h, q, 0, 0);
                    const slotItems = items.filter((it: ContentItem) => {
                      const itd = new Date(it.scheduled_at);
                      return (
                        isSameDay(itd, d) &&
                        itd.getHours() === h &&
                        Math.floor(itd.getMinutes() / 15) * 15 === q
                      );
                    });
                    return (
                      <DropSlot
                        key={q}
                        date={slot}
                        onSlotClick={onSlotClick}
                        hasItems={slotItems.length > 0}
                      >
                        <div className="space-y-1.5">
                          {slotItems.map((it: ContentItem) => (
                            <ContentCard
                              key={it.id}
                              item={it}
                              draggable={draggable}
                              onClick={() => onItemClick(it.id)}
                              selected={selectedId === it.id}
                              onSelect={onSelect}
                            />
                          ))}
                        </div>
                      </DropSlot>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function MonthItemPill({
  item,
  onClick,
  draggable,
  selected,
  onSelect,
}: {
  item: ContentItem;
  onClick: () => void;
  draggable: boolean;
  selected?: boolean;
  onSelect?: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging, transform } = useDraggable({
    id: item.id,
    disabled: !draggable,
  });
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 50 }
    : undefined;
  const timeStr =
    item.scheduled_at && !isNaN(new Date(item.scheduled_at).getTime())
      ? format(new Date(item.scheduled_at), "h:mm a")
      : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={[item.title, timeStr, item.brand ?? "PP"].filter(Boolean).join(", ")}
      className={cn(
        "group/pill relative flex items-center gap-1.5 px-1.5 py-1 rounded-md text-xs font-medium border border-border bg-background hover:bg-surface-2 hover:border-text-muted transition-colors cursor-pointer truncate select-none min-h-[24px]",
        PRIORITY_BORDER[item.priority],
        isDragging && "z-50 shadow-overlay transition-none",
        draggable && "cursor-grab active:cursor-grabbing",
        selected && "ring-1 ring-accent border-accent bg-accent-subtle",
      )}
    >
      <span
        className={cn(
          "text-xs font-semibold px-1 py-0.2 rounded border shrink-0 leading-none",
          BRAND_STYLES[(item.brand ?? "PP") as Brand],
        )}
      >
        {item.brand ?? "PP"}
      </span>
      {timeStr && (
        <span className="text-xs tabular-nums text-text-secondary shrink-0 leading-none">
          {timeStr}
        </span>
      )}
      <span className="truncate flex-1 text-left text-foreground">{item.title}</span>
    </div>
  );
}

function MonthlyView({
  cursor,
  start,
  end,
  items,
  onDayClick,
  onItemClick,
  onReschedule,
  draggable,
  selectedId,
  onSelect,
}: any) {
  const days: Date[] = [];
  let d = start;
  while (d < end) {
    days.push(d);
    d = addDays(d, 1);
  }
  const weeks: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));

  return (
    <div className="h-full flex flex-col min-h-0 select-none">
      {/* Weekday Header Row */}
      <div className="grid grid-cols-7 bg-sidebar/80 border-b border-border text-xs font-semibold text-muted-foreground text-center py-2 shrink-0">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((dayName) => (
          <div key={dayName}>{dayName}</div>
        ))}
      </div>

      {/* Grid of Weeks (Fills 100% remaining height equally for all 4-6 weeks) */}
      <div
        className="flex-1 grid min-h-0"
        style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(0, 1fr))` }}
      >
        {weeks.map((week, wi) => (
          <div key={wi} className="grid grid-cols-7 min-h-0 border-b border-border last:border-b-0">
            {week.map((day) => {
              const dayItems = items.filter((it: ContentItem) =>
                it.scheduled_at && !isNaN(new Date(it.scheduled_at).getTime())
                  ? isSameDay(new Date(it.scheduled_at), day)
                  : false,
              );
              const inMonth = isSameMonth(day, cursor);
              const isToday = isSameDay(day, new Date());
              const noon = new Date(day);
              noon.setHours(12, 0, 0, 0);

              const maxDisplay = weeks.length >= 6 ? 2 : 3;
              const visibleItems = dayItems.slice(0, maxDisplay);
              const extraCount = dayItems.length - maxDisplay;

              return (
                <MonthDayCell
                  key={day.toISOString()}
                  date={noon}
                  inMonth={inMonth}
                  isToday={isToday}
                  onDayClick={onDayClick}
                >
                  {/* Top Header inside Cell: Date number + Holiday */}
                  <div className="flex items-center justify-between mb-1 shrink-0">
                    <span
                      className={cn(
                        "text-xs font-semibold px-1.5 py-0.5 rounded-md flex items-center justify-center min-w-[22px] min-h-[22px]",
                        !inMonth && "text-muted-foreground",
                        inMonth && !isToday && "text-foreground",
                        isToday && "bg-primary text-primary-foreground font-semibold",
                      )}
                    >
                      {format(day, "d")}
                    </span>
                    <HolidayBanner date={day} className="border-none py-0 px-0" />
                  </div>

                  {/* Pills List */}
                  <div className="flex-1 min-h-0 space-y-1 overflow-hidden">
                    {visibleItems.map((it: ContentItem) => (
                      <MonthItemPill
                        key={it.id}
                        item={it}
                        draggable={draggable}
                        onClick={() => onItemClick(it.id)}
                        selected={selectedId === it.id}
                        onSelect={onSelect}
                      />
                    ))}
                  </div>

                  {/* "+N More" Popover if cell has extra items */}
                  {extraCount > 0 && (
                    <div className="mt-1 shrink-0">
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            onClick={(e) => e.stopPropagation()}
                            className="w-full text-left text-xs font-semibold text-accent hover:text-accent bg-accent-subtle hover:bg-surface-2 px-1.5 py-0.5 rounded transition-colors"
                          >
                            +{extraCount} more
                          </button>
                        </PopoverTrigger>
                        <PopoverContent
                          className="w-80 p-3 bg-card border-border space-y-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-between pb-2">
                            <span className="text-xs font-semibold text-foreground">
                              {format(day, "EEEE, MMM d")}
                            </span>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 text-xs text-accent px-2"
                              onClick={() => onDayClick(noon)}
                            >
                              + New post
                            </Button>
                          </div>
                          <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                            {dayItems.map((it: ContentItem) => (
                              <div
                                key={it.id}
                                className="space-y-1 bg-muted p-1.5 rounded-md border border-border"
                              >
                                <MonthItemPill
                                  item={it}
                                  draggable={draggable}
                                  onClick={() => onItemClick(it.id)}
                                  selected={selectedId === it.id}
                                  onSelect={onSelect}
                                />
                                {draggable && onReschedule && (() => {
                                  if (!it.scheduled_at || isNaN(new Date(it.scheduled_at).getTime())) return null;
                                  const curDate = new Date(it.scheduled_at);
                                  const rec = findRecommendedOpenDay(curDate, items);
                                  return (
                                    <div className="flex flex-col gap-1 pt-1">
                                      <div className="flex items-center gap-1.5 justify-between">
                                        <button
                                          type="button"
                                          title={`Move to recommended open date: ${rec.label}`}
                                          onClick={() => onReschedule(it.id, rec.date)}
                                          className="text-xs font-semibold bg-warning-subtle hover:bg-warning-subtle text-warning px-1.5 py-0.5 rounded transition-colors flex items-center gap-1"
                                        >
                                          <Sparkles className="h-3 w-3 text-muted-foreground shrink-0" />
                                          <span>Move to {rec.label}</span>
                                        </button>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            title="Move to tomorrow"
                                            onClick={() => onReschedule(it.id, addDays(curDate, 1))}
                                            className="text-xs font-semibold bg-background hover:bg-surface-2 text-accent border border-border px-1.5 py-0.5 rounded transition-colors"
                                          >
                                            +1d
                                          </button>
                                          <button
                                            type="button"
                                            title="Move to next week"
                                            onClick={() => onReschedule(it.id, addDays(curDate, 7))}
                                            className="text-xs font-semibold bg-background hover:bg-surface-2 text-accent border border-border px-1.5 py-0.5 rounded transition-colors"
                                          >
                                            +7d
                                          </button>
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-1.5 justify-between">
                                        <span className="text-xs text-muted-foreground">Or pick date:</span>
                                        <input
                                          type="date"
                                          value={format(curDate, "yyyy-MM-dd")}
                                          onChange={(e) => {
                                            if (e.target.value) {
                                              const newD = new Date(`${e.target.value}T09:00:00`);
                                              onReschedule(it.id, newD);
                                            }
                                          }}
                                          className="h-5 text-xs bg-background border border-border rounded px-1 text-foreground"
                                        />
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            ))}
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>
                  )}
                </MonthDayCell>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function MonthDayCell({
  date,
  inMonth,
  isToday,
  onDayClick,
  children,
}: {
  date: Date;
  inMonth: boolean;
  isToday: boolean;
  onDayClick: (d: Date) => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: slotId(date) });
  return (
    <div
      ref={setNodeRef}
      onClick={() => onDayClick(date)}
      className={cn(
        "border-l border-border h-full p-1.5 hover:bg-surface-2 cursor-pointer flex flex-col min-h-0 overflow-hidden transition-colors group/cell",
        !inMonth && "bg-muted",
        isOver && "bg-accent-subtle border-accent ring-1 ring-accent inset-0",
        isToday && "bg-accent-subtle",
      )}
    >
      {children}
    </div>
  );
}
