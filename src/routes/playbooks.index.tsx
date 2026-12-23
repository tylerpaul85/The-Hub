import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  BookOpen,
  Search,
  Sparkles,
  CheckCircle2,
  PlayCircle,
  ClipboardCheck,
  Clock,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ArrowLeft,
  Calendar,
  Layers,
  Film,
  Trophy,
  Award,
  Loader2,
} from "lucide-react";
import { useAgentAuth } from "@/hooks/use-agent-auth";
import { useAuth } from "@/hooks/use-auth";
import {
  getAgentCoursesDashboardFn,
  type LearnerCourseSummary,
} from "@/lib/playbooks-lms.functions";
import { PlaybookAiAssistant } from "@/components/playbooks/playbook-ai-assistant";
import { PlaybookQuizPlayerDialog } from "@/components/playbooks/playbook-quiz-player";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const searchSchema = z.object({
  q: z.string().optional(),
  course: z.string().optional(),
});

export const Route = createFileRoute("/playbooks/")({
  validateSearch: searchSchema,
  component: PlaybooksCourseCatalogPage,
});

function PlaybooksCourseCatalogPage() {
  const { q: initialQ, course: courseSlug } = Route.useSearch();
  const navigate = useNavigate();
  const { agent } = useAgentAuth();
  const { user } = useAuth();

  const learnerEmail = agent?.email || user?.email || undefined;
  const learnerName =
    agent?.full_name ||
    (user?.user_metadata as any)?.full_name ||
    (user?.user_metadata as any)?.name ||
    user?.email?.split("@")[0] ||
    undefined;

  const getDashboardFn = useServerFn(getAgentCoursesDashboardFn);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["agent-courses-dashboard", learnerEmail || "guest"],
    queryFn: () => getDashboardFn({ data: { agentEmail: learnerEmail } }),
  });

  const [search, setSearch] = useState(initialQ || "");
  const [showAi, setShowAi] = useState(false);
  const [aiInitialQuestion, setAiInitialQuestion] = useState<string | undefined>(undefined);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  const courses = data?.courses || [];
  const assignedCourses = data?.assignedCourses || [];
  const assignedLessons = (data?.assignedLessons || []) as any[];
  const stats = data?.overallStats;

  const selectedCourse: LearnerCourseSummary | null = useMemo(() => {
    if (!courseSlug) return null;
    return courses.find((c) => c.slug === courseSlug || c.id === courseSlug) || null;
  }, [courses, courseSlug]);

  // Filter courses & matching lessons for instant search
  const filteredCourses = useMemo(() => {
    const query = search.toLowerCase().trim();
    if (!query) return courses;
    return courses.filter((c) => {
      if (
        c.name.toLowerCase().includes(query) ||
        (c.description && c.description.toLowerCase().includes(query))
      ) {
        return true;
      }
      return c.sections.some(
        (s) =>
          s.name.toLowerCase().includes(query) ||
          s.lessons.some(
            (l) =>
              l.title.toLowerCase().includes(query) ||
              (l.summary && l.summary.toLowerCase().includes(query)),
          ),
      );
    });
  }, [courses, search]);

  const matchingLessons = useMemo(() => {
    const query = search.toLowerCase().trim();
    if (query.length < 2) return [];
    const hits: Array<{
      slug: string;
      title: string;
      courseName: string;
      sectionName: string;
      status: string;
    }> = [];
    for (const c of courses) {
      for (const s of c.sections) {
        for (const l of s.lessons) {
          if (
            l.title.toLowerCase().includes(query) ||
            (l.summary && l.summary.toLowerCase().includes(query)) ||
            s.name.toLowerCase().includes(query)
          ) {
            hits.push({
              slug: l.slug,
              title: l.title,
              courseName: c.name,
              sectionName: s.name,
              status: l.status,
            });
          }
        }
      }
    }
    return hits.slice(0, 8);
  }, [courses, search]);

  const handleAskAiWithSearch = () => {
    setAiInitialQuestion(search.trim() || undefined);
    setShowAi(true);
  };

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-24 text-center space-y-3">
        <Loader2 className="h-8 w-8 animate-spin text-gold mx-auto" />
        <p className="text-xs text-muted-foreground">Loading your MSREG courses &amp; playbooks...</p>
      </div>
    );
  }

  // =========================================================================
  // VIEW B: SINGLE COURSE OVERVIEW (GHL-STYLE SYLLABUS + SECTION QUIZZES)
  // =========================================================================
  if (selectedCourse) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Back Breadcrumb */}
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate({ to: "/playbooks", search: {} })}
          className="h-8 px-3 rounded-xl border-border bg-surface-1 hover:bg-surface-2 text-xs cursor-pointer gap-1.5"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Course Catalog</span>
        </Button>

        {/* Course Hero Banner */}
        <div className="rounded-2xl border border-border bg-gradient-to-br from-surface-1 via-surface-1 to-surface-2/60 p-5 sm:p-6 flex flex-col md:flex-row gap-6 shadow-lg">
          <div className="w-full md:w-72 aspect-video rounded-xl overflow-hidden border border-border/80 bg-surface-2 shrink-0">
            {selectedCourse.cover_image_url ? (
              <img
                src={selectedCourse.cover_image_url}
                alt={selectedCourse.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center bg-black/40 text-gold">
                <BookOpen className="h-10 w-10" />
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {selectedCourse.is_assigned && (
                  <Badge className="bg-gold/15 text-gold border border-gold/35 text-[10px] font-bold">
                    Assigned to You
                  </Badge>
                )}
                {selectedCourse.due_date && (
                  <Badge
                    variant="outline"
                    className="text-[10px] border-amber-500/40 bg-amber-500/10 text-amber-300"
                  >
                    <Calendar className="h-3 w-3 mr-1" />
                    Due {selectedCourse.due_date}
                  </Badge>
                )}
                <span className="text-[11px] text-muted-foreground">
                  {selectedCourse.sections.length} Sections • {selectedCourse.total_lessons} Lessons
                  {selectedCourse.total_quizzes > 0
                    ? ` • ${selectedCourse.total_quizzes} ${
                        selectedCourse.total_quizzes === 1 ? "Quiz" : "Quizzes"
                      }`
                    : ""}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                {selectedCourse.name}
              </h1>

              {selectedCourse.description && (
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-2xl">
                  {selectedCourse.description}
                </p>
              )}

              {selectedCourse.assignment_notes && (
                <p className="text-xs text-gold bg-gold/10 border border-gold/25 px-3 py-2 rounded-xl">
                  <strong>Manager Note:</strong> {selectedCourse.assignment_notes}
                </p>
              )}
            </div>

            {/* Progress Bar + Continue CTA */}
            <div className="space-y-3 pt-1">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">
                    {selectedCourse.completed_lessons} of {selectedCourse.total_lessons} lessons
                    completed
                  </span>
                  <span className="font-extrabold text-gold tabular-nums">
                    {selectedCourse.percent_complete}%
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-surface-2 overflow-hidden border border-border/50">
                  <div
                    className={`h-full transition-all duration-500 ${
                      selectedCourse.percent_complete === 100 ? "bg-emerald-400" : "bg-gold"
                    }`}
                    style={{ width: `${selectedCourse.percent_complete}%` }}
                  />
                </div>
              </div>

              {selectedCourse.next_lesson_slug && (
                <Link
                  to="/playbooks/$slug"
                  params={{ slug: selectedCourse.next_lesson_slug }}
                >
                  <Button className="h-10 px-5 rounded-xl bg-gold hover:bg-gold/90 text-navy font-extrabold text-xs sm:text-sm cursor-pointer gap-2 shadow-md">
                    <PlayCircle className="h-4 w-4" />
                    <span>
                      {selectedCourse.completed_lessons > 0
                        ? `Continue: ${selectedCourse.next_lesson_title}`
                        : "Start Course"}
                    </span>
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Course Sections & Lessons Accordion */}
        <div className="space-y-4">
          <h2 className="text-base font-bold text-foreground flex items-center gap-2">
            <Layers className="h-4 w-4 text-gold" />
            <span>Course Curriculum</span>
          </h2>

          {selectedCourse.sections.map((section, sIdx) => {
            const isCollapsed = collapsedSections[section.name];
            const secCompleted = section.lessons.filter((l) => l.status === "completed").length;

            return (
              <div
                key={section.name}
                className="rounded-2xl border border-border bg-surface-1 overflow-hidden shadow-xs"
              >
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedSections((prev) => ({
                      ...prev,
                      [section.name]: !prev[section.name],
                    }))
                  }
                  className="w-full px-5 py-4 bg-surface-2/50 border-b border-border/60 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-surface-2/80 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-[11px] font-bold text-gold bg-gold/10 px-2.5 py-0.5 rounded-md border border-gold/25 shrink-0">
                      Module {sIdx + 1}
                    </span>
                    <span className="text-sm sm:text-base font-bold text-foreground truncate">
                      {section.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs text-muted-foreground hidden sm:inline">
                      {secCompleted}/{section.lessons.length} done
                    </span>
                    {isCollapsed ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronUp className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                </button>

                {!isCollapsed && (
                  <div className="divide-y divide-border/50">
                    {section.lessons.map((lesson, lIdx) => (
                      <Link
                        key={lesson.id}
                        to="/playbooks/$slug"
                        params={{ slug: lesson.slug }}
                        className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-surface-2/50 transition-colors group"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          {lesson.status === "completed" ? (
                            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                          ) : lesson.status === "in_progress" ? (
                            <PlayCircle className="h-5 w-5 text-gold shrink-0" />
                          ) : (
                            <span className="h-5 w-5 rounded-full border border-border bg-surface-2 text-[10px] font-bold text-muted-foreground flex items-center justify-center shrink-0">
                              {lIdx + 1}
                            </span>
                          )}

                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground group-hover:text-gold transition-colors truncate">
                              {lesson.title}
                            </p>
                            {lesson.summary && (
                              <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                                {lesson.summary}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {lesson.video_url && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                              <Film className="h-3 w-3" /> Video
                            </span>
                          )}
                          <span className="text-[11px] text-muted-foreground hidden sm:inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {lesson.estimated_minutes}m
                          </span>
                          <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-gold group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </Link>
                    ))}

                    {/* Section Quizzes */}
                    {section.quizzes.map((quiz) => (
                      <div
                        key={quiz.id}
                        onClick={() => setActiveQuizId(quiz.id)}
                        className="px-5 py-3.5 bg-gold/[0.04] hover:bg-gold/[0.09] transition-colors cursor-pointer flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div
                            className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 border ${
                              quiz.passed
                                ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-400"
                                : "bg-gold/15 border-gold/35 text-gold"
                            }`}
                          >
                            <ClipboardCheck className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-foreground flex items-center gap-2 flex-wrap">
                              <span>{quiz.title}</span>
                              {quiz.required_to_advance && (
                                <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                                  Required
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {quiz.question_count} questions • Pass: {quiz.passing_score}%
                              {quiz.best_score !== null ? ` • Best Score: ${quiz.best_score}%` : ""}
                            </p>
                          </div>
                        </div>

                        <Button
                          size="sm"
                          variant={quiz.passed ? "outline" : "default"}
                          className={
                            quiz.passed
                              ? "h-8 text-xs border-emerald-500/40 text-emerald-400 bg-emerald-500/10"
                              : "h-8 text-xs bg-gold text-navy hover:bg-gold/90 font-bold"
                          }
                        >
                          {quiz.passed ? "Passed ✓ (Review)" : "Take Quiz"}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Quiz Player Dialog */}
        <PlaybookQuizPlayerDialog
          open={!!activeQuizId}
          onOpenChange={(o) => !o && setActiveQuizId(null)}
          quizId={activeQuizId}
          agentEmail={learnerEmail}
          agentName={learnerName}
          agentId={agent?.id || null}
          onCompleted={() => refetch()}
        />
      </div>
    );
  }

  // =========================================================================
  // VIEW A: COURSE CATALOG HOME (GHL LIBRARY + ASK AI + ASSIGNED TO ME)
  // =========================================================================
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Hero + Unified Search / Ask AI Bar */}
      <div className="rounded-3xl border border-border bg-gradient-to-br from-surface-1 via-surface-1 to-surface-2/80 p-6 sm:p-8 shadow-xl space-y-5 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gold">
              <Sparkles className="h-3.5 w-3.5" />
              MSREG Training Academy &amp; Playbooks
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              What do you want to master today?
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Browse our step-by-step courses, complete your assigned playbooks &amp; quizzes, or ask AI anything from the entire MSREG library.
            </p>
          </div>

          {stats && learnerEmail && (
            <div className="flex items-center gap-3 flex-wrap">
              <div className="px-3.5 py-2 rounded-xl bg-surface-2/80 border border-border text-center">
                <p className="text-base font-extrabold text-gold tabular-nums">
                  {stats.assigned_count}
                </p>
                <p className="text-[10px] uppercase font-semibold text-muted-foreground">
                  Assigned
                </p>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-surface-2/80 border border-border text-center">
                <p className="text-base font-extrabold text-emerald-400 tabular-nums">
                  {stats.completed_lessons}
                </p>
                <p className="text-[10px] uppercase font-semibold text-muted-foreground">
                  Lessons Done
                </p>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-surface-2/80 border border-border text-center">
                <p className="text-base font-extrabold text-blue-400 tabular-nums">
                  {stats.passed_quizzes}
                </p>
                <p className="text-[10px] uppercase font-semibold text-muted-foreground">
                  Quizzes Passed
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Unified Search + Ask AI Trigger */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && search.trim().endsWith("?")) {
                  handleAskAiWithSearch();
                }
              }}
              placeholder='Search courses & lessons, or ask a question like "What is our 10 day blitz?"...'
              className="pl-10 h-11 bg-surface-2/90 border-border rounded-xl text-sm"
            />
          </div>
          <Button
            type="button"
            onClick={() => (showAi && !search.trim() ? setShowAi(false) : handleAskAiWithSearch())}
            className="h-11 px-5 rounded-xl bg-gold hover:bg-gold/90 text-navy font-extrabold text-xs sm:text-sm cursor-pointer gap-2 shadow-md shrink-0"
          >
            <Sparkles className="h-4 w-4" />
            <span>{showAi && !search.trim() ? "Hide AI Assistant" : "Ask Playbooks AI"}</span>
          </Button>
        </div>

        {/* Instant Lesson Matches dropdown strip when typing */}
        {matchingLessons.length > 0 && (
          <div className="rounded-xl border border-border bg-surface-2/70 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Matching Lessons ({matchingLessons.length})
              </p>
              <button
                type="button"
                onClick={handleAskAiWithSearch}
                className="text-[11px] font-bold text-gold hover:underline cursor-pointer flex items-center gap-1"
              >
                <Sparkles className="h-3 w-3" />
                Ask AI &ldquo;{search.trim()}&rdquo;
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {matchingLessons.map((hit) => (
                <Link
                  key={hit.slug}
                  to="/playbooks/$slug"
                  params={{ slug: hit.slug }}
                  className="px-3 py-2 rounded-lg bg-surface-1 hover:bg-surface-2 border border-border/70 hover:border-gold/50 transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">{hit.title}</p>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {hit.courseName} • {hit.sectionName}
                    </p>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 text-gold shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Expandable Ask-AI Assistant Panel */}
      {showAi && (
        <PlaybookAiAssistant
          agentEmail={learnerEmail}
          agentName={learnerName}
          initialQuestion={aiInitialQuestion}
        />
      )}

      {/* ASSIGNED TO ME PRIORITY STRIP */}
      {(assignedCourses.length > 0 || assignedLessons.length > 0) && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-foreground flex items-center gap-2">
              <Award className="h-5 w-5 text-gold" />
              <span>Assigned to You</span>
            </h2>
            <span className="text-xs text-muted-foreground">
              {assignedCourses.length + assignedLessons.length} active assignments
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {assignedCourses.map((course) => (
              <div
                key={course.id}
                className="rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/[0.06] via-surface-1 to-surface-1 p-5 flex flex-col justify-between gap-4 shadow-md"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge className="bg-gold/15 text-gold border border-gold/30 text-[10px] font-bold">
                      Assigned Course
                    </Badge>
                    {course.due_date && (
                      <span className="text-[11px] font-semibold text-amber-300 flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        Due {course.due_date}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-foreground">{course.name}</h3>
                  {course.assignment_notes && (
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {course.assignment_notes}
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground">
                        {course.completed_lessons}/{course.total_lessons} lessons
                      </span>
                      <span className="font-bold text-gold">{course.percent_complete}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
                      <div
                        className={`h-full ${
                          course.percent_complete === 100 ? "bg-emerald-400" : "bg-gold"
                        }`}
                        style={{ width: `${course.percent_complete}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {course.next_lesson_slug && (
                      <Link
                        to="/playbooks/$slug"
                        params={{ slug: course.next_lesson_slug }}
                        className="flex-1"
                      >
                        <Button className="w-full h-9 bg-gold hover:bg-gold/90 text-navy font-bold text-xs cursor-pointer gap-1.5">
                          <PlayCircle className="h-3.5 w-3.5" />
                          <span>
                            {course.percent_complete === 100
                              ? "Review Course"
                              : course.completed_lessons > 0
                                ? "Continue"
                                : "Start Now"}
                          </span>
                        </Button>
                      </Link>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        navigate({ to: "/playbooks", search: { course: course.slug } })
                      }
                      className="h-9 text-xs border-border cursor-pointer"
                    >
                      Syllabus
                    </Button>
                  </div>
                </div>
              </div>
            ))}

            {assignedLessons.map((item) => (
              <div
                key={item.assignment_id}
                className="rounded-2xl border border-gold/40 bg-surface-1 p-5 flex flex-col justify-between gap-4 shadow-sm"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      variant="outline"
                      className="text-[10px] border-gold/40 bg-gold/10 text-gold font-bold"
                    >
                      Assigned Lesson
                    </Badge>
                    {item.status === "completed" && (
                      <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Completed
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-foreground">{item.title}</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {item.course} • {item.section}
                  </p>
                  {item.notes && (
                    <p className="text-xs text-gold/90 pt-1">{item.notes}</p>
                  )}
                </div>

                <Link to="/playbooks/$slug" params={{ slug: item.slug }}>
                  <Button className="w-full h-9 bg-gold hover:bg-gold/90 text-navy font-bold text-xs cursor-pointer gap-1.5">
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>{item.status === "completed" ? "Review Lesson" : "Open Playbook"}</span>
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* FULL GHL-STYLE COURSE CATALOG GRID */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-foreground flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-gold" />
            <span>Course Catalog</span>
          </h2>
          <span className="text-xs text-muted-foreground">
            {filteredCourses.length} {filteredCourses.length === 1 ? "course" : "courses"} available
          </span>
        </div>

        {filteredCourses.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface-1 p-12 text-center space-y-3">
            <BookOpen className="h-10 w-10 text-gold/50 mx-auto" />
            <h3 className="text-base font-bold text-foreground">No courses match your search</h3>
            <p className="text-xs text-muted-foreground">
              Try clearing your search or ask our AI assistant to look across all MSREG playbooks.
            </p>
            <Button
              onClick={handleAskAiWithSearch}
              className="bg-gold text-navy hover:bg-gold/90 font-bold text-xs cursor-pointer gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ask AI Instead</span>
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCourses.map((course) => (
              <div
                key={course.id}
                onClick={() =>
                  navigate({ to: "/playbooks", search: { course: course.slug } })
                }
                className="group rounded-2xl border border-border/80 bg-surface-1 overflow-hidden hover:border-gold/50 hover:shadow-xl hover:shadow-black/30 transition-all duration-300 cursor-pointer flex flex-col"
              >
                {/* 16:9 Course Cover */}
                <div className="relative aspect-video w-full bg-surface-2 overflow-hidden">
                  {course.cover_image_url ? (
                    <img
                      src={course.cover_image_url}
                      alt={course.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="h-full w-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-surface-2 via-surface-1 to-black text-center">
                      <BookOpen className="h-10 w-10 text-gold/60 mb-2" />
                      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {course.name}
                      </span>
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none" />

                  {/* Top Badges */}
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    {course.is_assigned ? (
                      <Badge className="bg-gold text-navy font-extrabold text-[10px] shadow-sm">
                        Assigned
                      </Badge>
                    ) : (
                      <span />
                    )}

                    {course.percent_complete === 100 && course.total_lessons > 0 && (
                      <Badge className="bg-emerald-500/90 text-white font-bold text-[10px] gap-1">
                        <Trophy className="h-3 w-3" /> Completed
                      </Badge>
                    )}
                  </div>

                  {/* Bottom Stats Pill */}
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-white/95">
                    <span className="bg-black/65 backdrop-blur-md px-2.5 py-0.5 rounded-full border border-white/10 font-medium flex items-center gap-1.5">
                      <Layers className="h-3 w-3 text-gold" />
                      {course.sections.length} Sections • {course.total_lessons} Lessons
                    </span>
                    {course.total_quizzes > 0 && (
                      <span className="bg-black/65 backdrop-blur-md px-2 py-0.5 rounded-full border border-white/10 font-medium flex items-center gap-1">
                        <ClipboardCheck className="h-3 w-3 text-gold" />
                        {course.total_quizzes} {course.total_quizzes === 1 ? "Quiz" : "Quizzes"}
                      </span>
                    )}
                  </div>
                </div>

                {/* Body */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold text-foreground group-hover:text-gold transition-colors line-clamp-1">
                      {course.name}
                    </h3>
                    {course.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {course.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-border/50">
                    {learnerEmail && course.total_lessons > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-muted-foreground">
                            {course.completed_lessons}/{course.total_lessons} completed
                          </span>
                          <span className="font-bold text-gold tabular-nums">
                            {course.percent_complete}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                          <div
                            className={`h-full ${
                              course.percent_complete === 100 ? "bg-emerald-400" : "bg-gold"
                            }`}
                            style={{ width: `${course.percent_complete}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs font-bold text-gold">
                      <span>
                        {course.completed_lessons > 0 ? "Continue Course" : "Open Course"}
                      </span>
                      <ChevronRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
