import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Users,
  UserPlus,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  BookOpen,
  ClipboardCheck,
  Trash2,
  Eye,
  Calendar,
  Loader2,
  Check,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import {
  listAssignablePeopleFn,
  assignToPeopleFn,
  removePersonAssignmentFn,
  listAllAssignmentsWithProgressFn,
  type AdminAssignmentProgressRow,
} from "@/lib/playbooks-lms.functions";
import type { PlaybookProduct, PlaybookRecord } from "@/lib/playbooks.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// ============================================================================
// REUSABLE ASSIGN-TO-PEOPLE DIALOG
// ============================================================================

interface AssignPlaybookDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: PlaybookProduct[];
  playbooks?: PlaybookRecord[];
  defaultProductId?: string | null;
  defaultProductName?: string | null;
  assignedBy?: string;
  onAssigned?: () => void;
}

export function AssignPlaybookDialog({
  open,
  onOpenChange,
  products,
  playbooks = [],
  defaultProductId,
  defaultProductName,
  assignedBy = "Admin",
  onAssigned,
}: AssignPlaybookDialogProps) {
  const listPeopleFn = useServerFn(listAssignablePeopleFn);
  const assignFn = useServerFn(assignToPeopleFn);

  const { data: people = [], isLoading: loadingPeople } = useQuery({
    queryKey: ["playbooks-assignable-people"],
    queryFn: () => listPeopleFn(),
    enabled: open,
  });

  const [assignType, setAssignType] = useState<"course" | "lesson">("course");
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<string>("");
  const [peopleSearch, setPeopleSearch] = useState("");
  const [selectedEmails, setSelectedEmails] = useState<Set<string>>(new Set());
  const [dueDate, setDueDate] = useState("");
  const [required, setRequired] = useState(true);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAssignType("course");
    setSelectedEmails(new Set());
    setPeopleSearch("");
    setDueDate("");
    setNotes("");
    setRequired(true);

    if (defaultProductId) {
      setSelectedCourseId(defaultProductId);
    } else if (defaultProductName) {
      const match = products.find((p) => p.name === defaultProductName);
      setSelectedCourseId(match?.id || products[0]?.id || "");
    } else {
      setSelectedCourseId(products[0]?.id || "");
    }
    setSelectedPlaybookId(playbooks[0]?.id || "");
  }, [open, defaultProductId, defaultProductName, products, playbooks]);

  const filteredPeople = useMemo(() => {
    const q = peopleSearch.toLowerCase().trim();
    if (!q) return people;
    return people.filter(
      (p) => p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q),
    );
  }, [people, peopleSearch]);

  const toggleEmail = (email: string) => {
    setSelectedEmails((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedEmails((prev) => {
      const next = new Set(prev);
      for (const p of filteredPeople) next.add(p.email);
      return next;
    });
  };

  const handleAssign = async () => {
    if (selectedEmails.size === 0) {
      toast.error("Select at least one person to assign.");
      return;
    }

    const pickedPeople = people
      .filter((p) => selectedEmails.has(p.email))
      .map((p) => ({
        email: p.email,
        name: p.name,
        toolbox_agent_id: p.toolbox_agent_id,
        agent_id: p.agent_id,
      }));

    const selectedCourse = products.find((p) => p.id === selectedCourseId);
    const selectedLesson = playbooks.find((p) => p.id === selectedPlaybookId);

    if (assignType === "course" && !selectedCourse) {
      toast.error("Please select a course.");
      return;
    }
    if (assignType === "lesson" && !selectedLesson) {
      toast.error("Please select a specific playbook/lesson.");
      return;
    }

    setSaving(true);
    try {
      const res = await assignFn({
        data: {
          people: pickedPeople,
          categoryId: assignType === "course" ? selectedCourse!.id : null,
          productName:
            assignType === "course" ? selectedCourse!.name : selectedLesson?.category || null,
          playbookId: assignType === "lesson" ? selectedLesson!.id : null,
          dueDate: dueDate || null,
          required,
          notes: notes.trim() || null,
          assignedBy,
        },
      });
      toast.success(
        `Assigned to ${res.assigned_count} ${res.assigned_count === 1 ? "person" : "people"}!`,
      );
      onAssigned?.();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to assign");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[95vw] max-h-[90vh] p-0 flex flex-col bg-surface-1 border border-border rounded-2xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border bg-surface-2/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gold/15 border border-gold/30 flex items-center justify-center text-gold">
              <UserPlus className="h-4.5 w-4.5" />
            </div>
            <div>
              <DialogHeader className="text-left space-y-0">
                <DialogTitle className="text-base font-bold text-foreground">
                  Assign Course or Playbook
                </DialogTitle>
              </DialogHeader>
              <p className="text-[11px] text-muted-foreground">
                Pick specific agents or staff and track their exact lesson &amp; quiz completion.
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Course vs Lesson toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-surface-2 border border-border">
            <button
              type="button"
              onClick={() => setAssignType("course")}
              className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                assignType === "course"
                  ? "bg-gold text-navy shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Entire Course
            </button>
            <button
              type="button"
              onClick={() => setAssignType("lesson")}
              disabled={playbooks.length === 0}
              className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                assignType === "lesson"
                  ? "bg-gold text-navy shadow-xs"
                  : "text-muted-foreground hover:text-foreground disabled:opacity-40"
              }`}
            >
              Single Playbook / Lesson
            </button>
          </div>

          {/* Target picker */}
          {assignType === "course" ? (
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-muted-foreground">Course *</Label>
              <select
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="w-full h-10 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold text-foreground"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.lessons_count} lessons)
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-muted-foreground">
                Playbook / Lesson *
              </Label>
              <select
                value={selectedPlaybookId}
                onChange={(e) => setSelectedPlaybookId(e.target.value)}
                className="w-full h-10 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold text-foreground"
              >
                {playbooks
                  .filter((p) => p.status === "published")
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.product || p.category}] {p.title}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {/* People Picker */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold text-muted-foreground">
                Select People ({selectedEmails.size} selected)
              </Label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="text-[11px] font-semibold text-gold hover:underline cursor-pointer"
                >
                  Select All ({filteredPeople.length})
                </button>
                {selectedEmails.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedEmails(new Set())}
                    className="text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={peopleSearch}
                onChange={(e) => setPeopleSearch(e.target.value)}
                placeholder="Search by agent name or email..."
                className="pl-9 h-9 text-xs bg-surface-2 border-border rounded-xl"
              />
            </div>

            <div className="max-h-56 overflow-y-auto rounded-xl border border-border bg-surface-2/30 divide-y divide-border/40">
              {loadingPeople ? (
                <div className="p-8 text-center">
                  <Loader2 className="h-5 w-5 animate-spin text-gold mx-auto" />
                </div>
              ) : filteredPeople.length === 0 ? (
                <p className="p-6 text-center text-xs text-muted-foreground">
                  No team members match &ldquo;{peopleSearch}&rdquo;.
                </p>
              ) : (
                filteredPeople.map((person) => {
                  const checked = selectedEmails.has(person.email);
                  return (
                    <button
                      key={person.email}
                      type="button"
                      onClick={() => toggleEmail(person.email)}
                      className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        checked ? "bg-gold/10" : "hover:bg-surface-2/60"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 ${
                            checked
                              ? "bg-gold border-gold text-navy"
                              : "bg-surface-1 border-border"
                          }`}
                        >
                          {checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">
                            {person.name}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {person.email}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface-1 border border-border text-muted-foreground shrink-0">
                        {person.source}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Due Date, Required, Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-muted-foreground">
                Target Due Date (Optional)
              </Label>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-9 text-xs bg-surface-2 border-border rounded-xl"
              />
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-surface-2/50 border border-border self-end h-9">
              <span className="text-xs font-semibold text-foreground">Required Training</span>
              <Switch checked={required} onCheckedChange={setRequired} />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-semibold text-muted-foreground">
                Note to Agent (Optional)
              </Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Complete Sections 1–3 before Monday morning huddle"
                className="h-9 text-xs bg-surface-2 border-border rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-border bg-surface-2/50 flex items-center justify-between gap-3 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving || selectedEmails.size === 0}
            onClick={handleAssign}
            className="h-9 px-5 bg-gold hover:bg-gold/90 text-navy font-bold text-xs cursor-pointer gap-1.5"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UserPlus className="h-3.5 w-3.5" />
            )}
            <span>
              {saving
                ? "Assigning..."
                : `Assign to ${selectedEmails.size || ""} ${
                    selectedEmails.size === 1 ? "Person" : "People"
                  }`}
            </span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// ADMIN PEOPLE & PROGRESS TRACKER TAB
// ============================================================================

interface PlaybookAssignmentsTrackerProps {
  products: PlaybookProduct[];
  playbooks: PlaybookRecord[];
  currentUserEmail?: string;
}

export function PlaybookAssignmentsTracker({
  products,
  playbooks,
  currentUserEmail,
}: PlaybookAssignmentsTrackerProps) {
  const listProgressFn = useServerFn(listAllAssignmentsWithProgressFn);
  const removeFn = useServerFn(removePersonAssignmentFn);

  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [assignOpen, setAssignOpen] = useState(false);
  const [detailRow, setDetailRow] = useState<AdminAssignmentProgressRow | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["playbooks-assignments-progress"],
    queryFn: () => listProgressFn(),
  });

  const rows = data?.rows || [];
  const summary = data?.summary || {
    total: 0,
    completed: 0,
    in_progress: 0,
    not_started: 0,
    overdue: 0,
    avg_completion_percent: 0,
  };

  const filteredRows = useMemo(() => {
    const q = search.toLowerCase().trim();
    return rows.filter((r) => {
      const matchQ =
        !q ||
        r.agent_name.toLowerCase().includes(q) ||
        r.agent_email.toLowerCase().includes(q) ||
        r.product_name.toLowerCase().includes(q) ||
        (r.playbook_title && r.playbook_title.toLowerCase().includes(q)) ||
        (r.current_lesson_title && r.current_lesson_title.toLowerCase().includes(q));
      const matchCourse = courseFilter === "all" || r.product_name === courseFilter;
      const matchStatus = statusFilter === "all" || r.status_label === statusFilter;
      return matchQ && matchCourse && matchStatus;
    });
  }, [rows, search, courseFilter, statusFilter]);

  const handleRemove = async (row: AdminAssignmentProgressRow) => {
    if (
      !window.confirm(
        `Unassign "${row.playbook_title || row.product_name}" from ${row.agent_name}?`,
      )
    ) {
      return;
    }
    try {
      await removeFn({ data: { assignmentId: row.assignment_id } });
      toast.success("Assignment removed");
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove assignment");
    }
  };

  const statusBadge = (status: AdminAssignmentProgressRow["status_label"]) => {
    switch (status) {
      case "completed":
        return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
      case "overdue":
        return "bg-rose-500/15 text-rose-400 border-rose-500/30";
      case "in_progress":
        return "bg-blue-500/15 text-blue-400 border-blue-500/30";
      default:
        return "bg-surface-2 text-muted-foreground border-border";
    }
  };

  const statusText = (status: AdminAssignmentProgressRow["status_label"]) => {
    switch (status) {
      case "completed":
        return "Completed";
      case "overdue":
        return "Overdue";
      case "in_progress":
        return "In Progress";
      default:
        return "Not Started";
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "Total Assigned", value: summary.total, tone: "text-foreground" },
          { label: "Completed", value: summary.completed, tone: "text-emerald-400" },
          { label: "In Progress", value: summary.in_progress, tone: "text-blue-400" },
          { label: "Not Started", value: summary.not_started, tone: "text-muted-foreground" },
          { label: "Overdue", value: summary.overdue, tone: "text-rose-400" },
          {
            label: "Avg Progress",
            value: `${summary.avg_completion_percent}%`,
            tone: "text-gold",
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-border bg-surface-1 p-3.5 space-y-1"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {kpi.label}
            </p>
            <p className={`text-xl font-extrabold tabular-nums ${kpi.tone}`}>{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-4 rounded-2xl bg-surface-1 border border-border">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search agent, course, or current lesson..."
              className="pl-9 h-9 text-xs bg-surface-2 border-border"
            />
          </div>

          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="h-9 rounded-md border border-border bg-surface-2 px-3 text-xs text-foreground"
          >
            <option value="all">All Courses</option>
            {products.map((p) => (
              <option key={p.id} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border border-border bg-surface-2 px-3 text-xs text-foreground"
          >
            <option value="all">All Statuses</option>
            <option value="overdue">Overdue</option>
            <option value="in_progress">In Progress</option>
            <option value="not_started">Not Started</option>
            <option value="completed">Completed</option>
          </select>
        </div>

        <Button
          onClick={() => setAssignOpen(true)}
          className="h-9 px-4 bg-gold hover:bg-gold/90 text-navy font-bold text-xs cursor-pointer gap-1.5 shrink-0"
        >
          <UserPlus className="h-3.5 w-3.5" />
          <span>Assign to People</span>
        </Button>
      </div>

      {/* Tracker Table */}
      {isLoading ? (
        <div className="py-16 text-center space-y-2">
          <Loader2 className="h-7 w-7 animate-spin text-gold mx-auto" />
          <p className="text-xs text-muted-foreground">Loading learner progress...</p>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-border bg-surface-1/50 p-12 text-center space-y-3">
          <Users className="h-10 w-10 text-gold/60 mx-auto" />
          <h4 className="text-sm font-bold text-foreground">
            {rows.length === 0
              ? "No Playbooks Assigned to Specific People Yet"
              : "No Assignments Match Your Filters"}
          </h4>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Assign any course or playbook to specific agents to track exactly which lesson they are on, quiz scores, and due dates.
          </p>
          <Button
            onClick={() => setAssignOpen(true)}
            className="mt-1 h-9 px-4 bg-gold hover:bg-gold/90 text-navy font-bold text-xs cursor-pointer gap-1.5"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Assign First Course</span>
          </Button>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface-1 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-surface-2/70 text-muted-foreground font-bold border-b border-border uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="p-4">Person</th>
                  <th className="p-4">Assigned Course / Lesson</th>
                  <th className="p-4">Progress</th>
                  <th className="p-4">Where They Are At</th>
                  <th className="p-4">Quizzes</th>
                  <th className="p-4">Status / Due</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredRows.map((row) => (
                  <tr
                    key={row.assignment_id}
                    onClick={() => setDetailRow(row)}
                    className="hover:bg-surface-2/50 transition-colors cursor-pointer"
                  >
                    <td className="p-4">
                      <p className="font-bold text-foreground">{row.agent_name}</p>
                      <p className="text-[11px] text-muted-foreground">{row.agent_email}</p>
                    </td>

                    <td className="p-4">
                      <p className="font-semibold text-foreground">
                        {row.playbook_title || row.product_name}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {row.assignment_type === "course"
                          ? "Full Course"
                          : `Single Playbook • ${row.product_name}`}
                      </p>
                    </td>

                    <td className="p-4 min-w-[160px]">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-foreground tabular-nums">
                            {row.percent_complete}%
                          </span>
                          <span className="text-muted-foreground">
                            {row.completed_lessons}/{row.total_lessons} lessons
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              row.percent_complete === 100 ? "bg-emerald-400" : "bg-gold"
                            }`}
                            style={{ width: `${row.percent_complete}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="p-4 max-w-[220px]">
                      {row.status_label === "completed" ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold text-[11px]">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Finished all lessons
                        </span>
                      ) : row.current_lesson_title ? (
                        <div>
                          <p className="text-xs font-medium text-foreground truncate">
                            {row.current_lesson_title}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {row.last_active_at
                              ? `Active ${new Date(row.last_active_at).toLocaleDateString()}`
                              : "Hasn't opened yet"}
                          </p>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>

                    <td className="p-4 whitespace-nowrap">
                      {row.quizzes_total > 0 ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            row.quizzes_passed === row.quizzes_total
                              ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                              : "bg-surface-2 text-foreground border-border"
                          }`}
                        >
                          <ClipboardCheck className="h-3 w-3" />
                          {row.quizzes_passed}/{row.quizzes_total} passed
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-[11px]">No quizzes</span>
                      )}
                    </td>

                    <td className="p-4 whitespace-nowrap">
                      <div className="space-y-1">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusBadge(
                            row.status_label,
                          )}`}
                        >
                          {statusText(row.status_label)}
                        </Badge>
                        {row.due_date && (
                          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                            <Calendar className="h-2.5 w-2.5" />
                            Due {row.due_date}
                          </p>
                        )}
                      </div>
                    </td>

                    <td
                      className="p-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDetailRow(row)}
                          className="h-8 px-2 text-xs text-muted-foreground hover:text-gold cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5 mr-1" />
                          Details
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleRemove(row)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Assign Dialog */}
      <AssignPlaybookDialog
        open={assignOpen}
        onOpenChange={setAssignOpen}
        products={products}
        playbooks={playbooks}
        assignedBy={currentUserEmail || "Admin"}
        onAssigned={() => refetch()}
      />

      {/* Per-Person Breakdown Detail Dialog */}
      <Dialog open={!!detailRow} onOpenChange={(o) => !o && setDetailRow(null)}>
        <DialogContent className="max-w-2xl w-[95vw] max-h-[88vh] p-0 flex flex-col bg-surface-1 border border-border rounded-2xl overflow-hidden">
          {detailRow && (
            <>
              <div className="px-6 py-4 border-b border-border bg-surface-2/60">
                <DialogHeader className="text-left space-y-1">
                  <DialogTitle className="text-base font-bold text-foreground">
                    {detailRow.agent_name} — {detailRow.playbook_title || detailRow.product_name}
                  </DialogTitle>
                </DialogHeader>
                <p className="text-xs text-muted-foreground">
                  {detailRow.agent_email} • {detailRow.completed_lessons} of{" "}
                  {detailRow.total_lessons} lessons completed ({detailRow.percent_complete}%)
                  {detailRow.due_date ? ` • Due ${detailRow.due_date}` : ""}
                </p>
                {detailRow.notes && (
                  <p className="text-xs text-gold mt-1.5 bg-gold/10 px-3 py-1.5 rounded-lg border border-gold/25">
                    Note: {detailRow.notes}
                  </p>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {/* Lesson-by-lesson status */}
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-gold" />
                    <span>Lesson Breakdown</span>
                  </h4>
                  <div className="rounded-xl border border-border divide-y divide-border/50 overflow-hidden">
                    {detailRow.lesson_breakdown.map((l) => (
                      <div
                        key={l.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-surface-2/20"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">
                            {l.title}
                          </p>
                          <p className="text-[10px] text-muted-foreground">{l.section}</p>
                        </div>
                        <div className="text-right shrink-0">
                          {l.status === "completed" ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Done{" "}
                              {l.completed_at
                                ? new Date(l.completed_at).toLocaleDateString()
                                : ""}
                            </span>
                          ) : l.status === "in_progress" ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-400">
                              <Clock className="h-3.5 w-3.5" />
                              Opened{" "}
                              {l.last_viewed_at
                                ? new Date(l.last_viewed_at).toLocaleDateString()
                                : ""}
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">Not started</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Quizzes Breakdown */}
                {detailRow.quiz_breakdown.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <ClipboardCheck className="h-3.5 w-3.5 text-gold" />
                      <span>Section Quizzes</span>
                    </h4>
                    <div className="rounded-xl border border-border divide-y divide-border/50 overflow-hidden">
                      {detailRow.quiz_breakdown.map((q) => (
                        <div
                          key={q.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-surface-2/20"
                        >
                          <div>
                            <p className="text-xs font-semibold text-foreground">{q.title}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {q.section_name} • Pass: {q.passing_score}% • {q.attempts_count}{" "}
                              {q.attempts_count === 1 ? "attempt" : "attempts"}
                            </p>
                          </div>
                          <div>
                            {q.best_score !== null ? (
                              <Badge
                                variant="outline"
                                className={`text-[11px] font-bold ${
                                  q.passed
                                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                    : "bg-amber-500/15 text-amber-400 border-amber-500/30"
                                }`}
                              >
                                {q.best_score}% ({q.passed ? "Passed" : "Retry"})
                              </Badge>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">
                                Not taken
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
