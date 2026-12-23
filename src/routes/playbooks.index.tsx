import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { formatDay } from "@/lib/dates";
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
        <Loader2 className="h-8 w-8 animate-spin text-accent mx-auto" />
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
          className="h-8 px-3 rounded-md border-border bg-surface-1 hover:bg-surface-2 text-xs cursor-pointer gap-1.5"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to course catalog</span>
        </Button>

        {/* Course Hero Banner */}
        <div className="rounded-lg border border-border bg-surface-1 p-5 sm:p-6 flex flex-col md:flex-row gap-6">
          <div className="w-full md:w-72 aspect-video rounded-lg overflow-hidden bg-surface-2 shrink-0">
            {selectedCourse.cover_image_url ? (
              <img
                src={selectedCourse.cover_image_url}
                alt={selectedCourse.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center bg-black/40 text-accent">
                <BookOpen className="h-10 w-10" />
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {selectedCourse.is_assigned && (
                  <Badge className="bg-accent-subtle text-accent text-xs font-semibold">
                    Assigned to you
                  </Badge>
                )}
                {selectedCourse.due_date && (
                  <Badge
                    variant="outline"
                    className="text-xs border-warning-line bg-warning-subtle text-warning"
                  >
                    <Calendar className="h-3 w-3 mr-1" />
                    Due {formatDay(selectedCourse.due_date)}
                  </Badge>
                )}
                <span className="text-xs text-muted-foreground">
                  {selectedCourse.total_lessons}{" "}
                  {selectedCourse.total_lessons === 1 ? "lesson" : "lessons"}
                  {selectedCourse.total_quizzes > 0
                    ? `, ${selectedCourse.total_quizzes} ${
                        selectedCourse.total_quizzes === 1 ? "quiz" : "quizzes"
                      }`
                    : ""}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-semibold text-foreground">
                {selectedCourse.name}
              </h1>

              {selectedCourse.description && (
                <p className="text-muted-foreground leading-relaxed max-w-2xl text-sm">
                  {selectedCourse.description}
                </p>
              )}

              {selectedCourse.assignment_notes && (
                <p className="text-xs text-accent bg-accent-subtle px-3 py-2 rounded-md">
                  <strong>Manager note:</strong> {selectedCourse.assignment_notes}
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
                  <span className="font-semibold text-accent tabular-nums">
                    {selectedCourse.percent_complete}%
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-surface-2 overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-300 ${
                      selectedCourse.percent_complete === 100 ? "bg-success" : "bg-primary"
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
                  <Button className="h-10 px-5 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground font-semibold cursor-pointer gap-2 text-sm">
                    <PlayCircle className="h-4 w-4" />
                    <span>
                      {selectedCourse.completed_lessons > 0
                        ? `Continue: ${selectedCourse.next_lesson_title}`
                        : "Start course"}
                    </span>
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Course Sections & Lessons Accordion */}
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            Lessons
          </h2>

          {selectedCourse.sections.map((section) => {
            const isCollapsed = collapsedSections[section.name];
            const secCompleted = section.lessons.filter((l) => l.status === "completed").length;

            return (
              <div
                key={section.name}
                className="rounded-lg border border-border bg-surface-1 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedSections((prev) => ({
                      ...prev,
                      [section.name]: !prev[section.name],
                    }))
                  }
                  className="w-full px-5 py-4 bg-surface-2 border-b border-border flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-surface-3 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-sm sm:text-base font-semibold text-foreground truncate">
                      {section.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs text-muted-foreground hidden sm:inline">
                      {secCompleted} of {section.lessons.length} done
                    </span>
                    {isCollapsed ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronUp className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                </button>

                {!isCollapsed && (
                  <div className="divide-y divide-border">
                    {section.lessons.map((lesson, lIdx) => (
                      <Link
                        key={lesson.id}
                        to="/playbooks/$slug"
                        params={{ slug: lesson.slug }}
                        className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-surface-2 transition-colors group"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          {lesson.status === "completed" ? (
                            <CheckCircle2 className="h-5 w-5 text-success shrink-0" />
                          ) : lesson.status === "in_progress" ? (
                            <PlayCircle className="h-5 w-5 text-muted-foreground shrink-0" />
                          ) : (
                            <span className="h-5 w-5 rounded-full bg-surface-2 text-xs font-semibold text-muted-foreground flex items-center justify-center shrink-0">
                              {lIdx + 1}
                            </span>
                          )}

                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground group-hover:text-accent transition-colors truncate">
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
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-info bg-info-subtle px-2 py-0.5 rounded">
                              <Film className="h-3 w-3" /> Video
                            </span>
                          )}
                          <span className="text-xs text-muted-foreground hidden sm:inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {lesson.estimated_minutes}m
                          </span>
                          <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-accent transition-colors" />
                        </div>
                      </Link>
                    ))}

                    {/* Section Quizzes */}
                    {section.quizzes.map((quiz) => (
                      <div
                        key={quiz.id}
                        onClick={() => setActiveQuizId(quiz.id)}
                        className="px-5 py-3.5 bg-accent-subtle hover:bg-surface-2 transition-colors cursor-pointer flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div
                            className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 border ${
                              quiz.passed
                                ? "bg-success-subtle border-success-line text-success"
                                : "bg-accent-subtle border-border"
                            }`}
                          >
                            <ClipboardCheck className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground flex items-center gap-2 flex-wrap">
                              <span>{quiz.title}</span>
                              {quiz.required_to_advance && (
                                <span className="text-xs px-1.5 py-0.5 rounded bg-warning-subtle text-warning font-semibold">
                                  Required
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {quiz.question_count} questions • pass: {quiz.passing_score}%
                              {quiz.best_score !== null ? ` • Best Score: ${quiz.best_score}%` : ""}
                            </p>
                          </div>
                        </div>

                        <Button
                          size="sm"
                          variant={quiz.passed ? "outline" : "default"}
                          className={
                            quiz.passed
                              ? "h-8 text-xs border-success-line text-success bg-success-subtle"
                              : "h-8 text-xs bg-primary text-primary-foreground hover:bg-primary-hover font-semibold"
                          }
                        >
                          {quiz.passed ? "Passed ✓ (review)" : "Take quiz"}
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
      <div className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold leading-tight">What do you want to learn?</h1>
            {stats && learnerEmail && (
              <p className="mt-1 text-sm text-text-secondary">
                {stats.assigned_count === 0
                  ? "Nothing is assigned to you right now."
                  : `${stats.assigned_count} assigned to you.`}{" "}
                {stats.completed_lessons > 0 &&
                  `You've finished ${stats.completed_lessons} ${stats.completed_lessons === 1 ? "lesson" : "lessons"}.`}
              </p>
            )}
          </div>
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
              placeholder="Search lessons, or ask a question"
              className="pl-10 h-11 rounded-md text-sm"
            />
          </div>
          <Button
            type="button"
            onClick={() => (showAi && !search.trim() ? setShowAi(false) : handleAskAiWithSearch())}
            className="h-11 px-5 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground font-semibold cursor-pointer gap-2 shrink-0 text-sm"
          >
            <Sparkles className="h-4 w-4" />
            <span>{showAi && !search.trim() ? "Close Ask AI" : "Ask AI"}</span>
          </Button>
        </div>

        {/* Instant Lesson Matches dropdown strip when typing */}
        {matchingLessons.length > 0 && (
          <div className="rounded-lg bg-surface-2 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-muted-foreground">
                Matching lessons ({matchingLessons.length})
              </p>
              <button
                type="button"
                onClick={handleAskAiWithSearch}
                className="text-xs font-semibold text-accent hover:underline cursor-pointer flex items-center gap-1"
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
                  className="px-3 py-2 rounded-lg bg-surface-1 hover:bg-surface-2 border border-border hover:border-text-muted transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{hit.title}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {hit.courseName}, {hit.sectionName}
                    </p>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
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
            <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
              <Award className="h-5 w-5 text-muted-foreground" />
              <span>Assigned to you</span>
            </h2>
            <span className="text-xs text-muted-foreground">
              {assignedCourses.length + assignedLessons.length} active assignments
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {assignedCourses.map((course) => (
              <div
                key={course.id}
                className="rounded-lg border border-border bg-surface-1 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge className="bg-accent-subtle text-accent text-xs font-semibold">
                      Assigned course
                    </Badge>
                    {course.due_date && (
                      <span className="text-xs font-semibold text-warning flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        Due {course.due_date}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-foreground">{course.name}</h3>
                  {course.assignment_notes && (
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {course.assignment_notes}
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">
                        {course.completed_lessons}/{course.total_lessons} lessons
                      </span>
                      <span className="font-semibold text-accent">{course.percent_complete}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
                      <div
                        className={`h-full ${
                          course.percent_complete === 100 ? "bg-success" : "bg-primary"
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
                        <Button className="w-full h-9 bg-primary hover:bg-primary-hover text-primary-foreground font-semibold text-xs cursor-pointer gap-1.5">
                          <PlayCircle className="h-3.5 w-3.5" />
                          <span>
                            {course.percent_complete === 100
                              ? "Review course"
                              : course.completed_lessons > 0
                                ? "Continue"
                                : "Start now"}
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
                className="rounded-lg border border-border bg-surface-1 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      variant="outline"
                      className="text-xs border-border bg-surface-2 text-text-secondary font-semibold"
                    >
                      Assigned lesson
                    </Badge>
                    {item.status === "completed" && (
                      <span className="text-xs font-semibold text-success flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Completed
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-foreground">{item.title}</h3>
                  <p className="text-xs text-muted-foreground">
                    {item.course} • {item.section}
                  </p>
                  {item.notes && (
                    <p className="text-xs text-accent pt-1">{item.notes}</p>
                  )}
                </div>

                <Link to="/playbooks/$slug" params={{ slug: item.slug }}>
                  <Button className="w-full h-9 bg-primary hover:bg-primary-hover text-primary-foreground font-semibold text-xs cursor-pointer gap-1.5">
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>{item.status === "completed" ? "Review lesson" : "Open playbook"}</span>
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
          <h2 className="text-base font-semibold">All courses</h2>
        </div>

        {filteredCourses.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface-1 p-12 text-center space-y-3">
            <BookOpen className="h-10 w-10 text-muted-foreground mx-auto" />
            <h3 className="text-base font-semibold text-foreground">No courses match your search</h3>
            <p className="text-xs text-muted-foreground">
              Try clearing your search or ask our AI assistant to look across all MSREG playbooks.
            </p>
            <Button
              onClick={handleAskAiWithSearch}
              className="bg-primary text-primary-foreground hover:bg-primary-hover font-semibold text-xs cursor-pointer gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ask AI instead</span>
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
                className="group rounded-lg border border-border bg-surface-1 overflow-hidden hover:border-text-muted transition-colors duration-150 cursor-pointer flex flex-col"
              >
                {/* 16:9 Course Cover */}
                <div className="relative aspect-video w-full bg-surface-2 overflow-hidden">
                  {course.cover_image_url ? (
                    <img
                      src={course.cover_image_url}
                      alt={course.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-150"
                    />
                  ) : (
                    <div className="h-full w-full flex flex-col items-center justify-center p-6 bg-surface-1 text-center">
                      <BookOpen className="h-10 w-10 text-muted-foreground mb-2" />
                      <span className="text-xs font-semibold text-muted-foreground">
                        {course.name}
                      </span>
                    </div>
                  )}


                  {/* Top Badges */}
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    {course.is_assigned ? (
                      <Badge className="bg-primary text-primary-foreground font-semibold text-xs">
                        Assigned
                      </Badge>
                    ) : (
                      <span />
                    )}

                    {course.percent_complete === 100 && course.total_lessons > 0 && (
                      <Badge className="bg-success-subtle text-success font-semibold text-xs gap-1">
                        <Trophy className="h-3 w-3" /> Completed
                      </Badge>
                    )}
                  </div>

                </div>

                {/* Body */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <h3 className="text-base font-semibold text-foreground group-hover:text-accent transition-colors line-clamp-1">
                      {course.name}
                    </h3>
                    {course.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {course.description}
                      </p>
                    )}
                    <p className="text-xs text-text-secondary">
                      {course.total_lessons} {course.total_lessons === 1 ? "lesson" : "lessons"}
                      {course.total_quizzes > 0 &&
                        `, ${course.total_quizzes} ${course.total_quizzes === 1 ? "quiz" : "quizzes"}`}
                    </p>
                  </div>

                  <div className="space-y-2.5 pt-2">
                    {learnerEmail && course.total_lessons > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">
                            {course.completed_lessons}/{course.total_lessons} completed
                          </span>
                          <span className="font-semibold text-accent tabular-nums">
                            {course.percent_complete}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                          <div
                            className={`h-full ${
                              course.percent_complete === 100 ? "bg-success" : "bg-primary"
                            }`}
                            style={{ width: `${course.percent_complete}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs font-semibold text-accent">
                      <span>
                        {course.completed_lessons > 0 ? "Continue course" : "Open course"}
                      </span>
                      <ChevronRight className="h-4 w-4 transition-transform" />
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
