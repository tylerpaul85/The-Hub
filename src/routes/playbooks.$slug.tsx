import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  Sparkles,
  BookOpen,
  Film,
  FileDown,
  Menu,
  X,
  Loader2,
  PlayCircle,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { toast } from "sonner";
import { useAgentAuth } from "@/hooks/use-agent-auth";
import { useAuth } from "@/hooks/use-auth";
import {
  getAgentLessonPlayerFn,
  recordLessonViewFn,
  completeLessonFn,
} from "@/lib/playbooks-lms.functions";
import { PlaybookContentRenderer } from "@/components/playbooks/playbook-content-renderer";
import { PlaybookAiAssistant } from "@/components/playbooks/playbook-ai-assistant";
import { PlaybookQuizPlayerDialog } from "@/components/playbooks/playbook-quiz-player";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/playbooks/$slug")({
  component: PlaybookLessonPlayerPage,
});

function getStandaloneVideoEmbed(url: string): { type: "iframe" | "video"; src: string } | null {
  const clean = url.trim();
  const yt = clean.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  if (yt) return { type: "iframe", src: `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0` };

  const vimeo = clean.match(/(?:vimeo\.com\/(?:video\/)?|player\.vimeo\.com\/video\/)(\d+)/);
  if (vimeo) return { type: "iframe", src: `https://player.vimeo.com/video/${vimeo[1]}` };

  const loom = clean.match(/loom\.com\/(?:share|embed)\/([a-zA-Z0-9]+)/);
  if (loom) return { type: "iframe", src: `https://www.loom.com/embed/${loom[1]}` };

  if (clean.includes(".supabase.co/storage/") || /\.(mp4|webm|mov|ogg)(\?.*)?$/i.test(clean)) {
    return { type: "video", src: clean };
  }
  return null;
}

function PlaybookLessonPlayerPage() {
  const { slug } = Route.useParams();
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

  const loadPlayerFn = useServerFn(getAgentLessonPlayerFn);
  const recordViewFn = useServerFn(recordLessonViewFn);
  const markCompleteFn = useServerFn(completeLessonFn);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [savingComplete, setSavingComplete] = useState(false);
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["agent-lesson-player", slug, learnerEmail || "guest"],
    queryFn: () => loadPlayerFn({ data: { slug, agentEmail: learnerEmail } }),
  });

  // Automatically record lesson view so admin knows "where they are at"
  useEffect(() => {
    if (!data?.lesson?.id || !learnerEmail) return;
    recordViewFn({
      data: {
        playbookId: data.lesson.id,
        agentEmail: learnerEmail,
        agentName: learnerName,
        agentId: agent?.id || null,
      },
    }).catch(() => {});
  }, [data?.lesson?.id, learnerEmail]);

  const handleToggleComplete = async (andContinue: boolean) => {
    if (!data?.lesson) return;
    if (!learnerEmail) {
      toast.info("Sign in with Google at the top right to save your lesson progress.");
      if (andContinue && data.nextLesson) {
        navigate({ to: "/playbooks/$slug", params: { slug: data.nextLesson.slug } });
      }
      return;
    }

    const nextCompleted = andContinue ? true : data.lesson.status !== "completed";
    setSavingComplete(true);
    try {
      await markCompleteFn({
        data: {
          playbookId: data.lesson.id,
          agentEmail: learnerEmail,
          agentName: learnerName,
          agentId: agent?.id || null,
          completed: nextCompleted,
        },
      });
      await refetch();

      if (nextCompleted) {
        toast.success("Lesson marked complete!");
        if (andContinue) {
          if (data.sectionQuiz && !data.sectionQuiz.passed) {
            setActiveQuizId(data.sectionQuiz.id);
          } else if (data.nextLesson) {
            navigate({ to: "/playbooks/$slug", params: { slug: data.nextLesson.slug } });
          }
        }
      } else {
        toast.info("Marked as in progress");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to update progress");
    } finally {
      setSavingComplete(false);
    }
  };

  if (isLoading) {
    return (
      <div className="py-24 text-center space-y-3">
        <Loader2 className="h-8 w-8 animate-spin text-accent mx-auto" />
        <p className="text-xs text-muted-foreground">Loading lesson...</p>
      </div>
    );
  }

  if (error || !data?.lesson) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <BookOpen className="h-10 w-10 text-muted-foreground mx-auto" />
        <h2 className="text-lg font-semibold text-foreground">Lesson not found</h2>
        <p className="text-xs text-muted-foreground">
          This playbook lesson may have been moved or unpublished.
        </p>
        <Link to="/playbooks">
          <Button className="bg-primary text-primary-foreground hover:bg-primary-hover font-semibold text-xs">
            Back to course catalog
          </Button>
        </Link>
      </div>
    );
  }

  const { lesson, course, prevLesson, nextLesson, sectionQuiz } = data;
  const isCompleted = lesson.status === "completed";
  const videoEmbed = lesson.video_url ? getStandaloneVideoEmbed(lesson.video_url) : null;

  const syllabusContent = course ? (
    <div className="flex flex-col h-full">
      {/* Course Title + Progress */}
      <div className="p-4 border-b border-border space-y-2.5">
        <Link
          to="/playbooks"
          search={{ course: course.slug }}
          className="text-xs font-semibold text-accent hover:underline inline-flex items-center gap-1"
        >
          <ArrowLeft className="h-3 w-3" />
          <span>Course overview</span>
        </Link>

        <h2 className="text-sm font-semibold text-foreground leading-snug">{course.name}</h2>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              {course.completed_lessons}/{course.total_lessons} lessons
            </span>
            <span className="font-semibold text-accent tabular-nums">{course.percent_complete}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
            <div
              className={`h-full transition-[width] ${
                course.percent_complete === 100 ? "bg-success" : "bg-primary"
              }`}
              style={{ width: `${course.percent_complete}%` }}
            />
          </div>
        </div>
      </div>

      {/* Sections & Lessons List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {course.sections.map((sec) => (
          <div key={sec.name} className="space-y-1">
            <p className="px-2 text-xs font-semibold text-muted-foreground">
              {sec.name}
            </p>
            <div className="space-y-0.5">
              {sec.lessons.map((l) => {
                const active = l.id === lesson.id;
                return (
                  <Link
                    key={l.id}
                    to="/playbooks/$slug"
                    params={{ slug: l.slug }}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-start gap-2.5 px-2.5 py-2 rounded-md text-xs transition-colors ${
                      active
                        ? "bg-accent-subtle text-accent font-semibold"
                        : "text-foreground hover:bg-surface-2 border border-transparent"
                    }`}
                  >
                    {l.status === "completed" ? (
                      <CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" />
                    ) : active ? (
                      <PlayCircle className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                    )}
                    <span className="leading-snug flex-1">{l.title}</span>
                  </Link>
                );
              })}

              {sec.quizzes.map((qz) => (
                <button
                  key={qz.id}
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setActiveQuizId(qz.id);
                  }}
                  className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs bg-accent-subtle hover:bg-surface-2 text-foreground transition-colors cursor-pointer mt-1"
                >
                  <span className="flex items-center gap-2 min-w-0 font-semibold">
                    <ClipboardCheck
                      className={`h-4 w-4 shrink-0 ${
                        qz.passed ? "text-success" : "text-muted-foreground"
                      }`}
                    />
                    <span className="truncate">{qz.title}</span>
                  </span>
                  {qz.passed && (
                    <span className="text-xs font-semibold text-success shrink-0">
                      {qz.best_score}%
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  ) : null;

  return (
    <div className="flex min-h-[calc(100vh-4rem)]">
      {/* Desktop Collapsible Left Syllabus */}
      {course && sidebarOpen && (
        <aside className="hidden lg:block w-80 shrink-0 border-r border-border bg-surface-1 sticky top-16 h-[calc(100vh-4rem)]">
          {syllabusContent}
        </aside>
      )}

      {/* Mobile Syllabus Drawer */}
      {course && mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-80 max-w-[85vw] bg-surface-1 border-r border-border h-full flex flex-col">
            <div className="p-3 border-b border-border flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Course curriculum</span>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => setMobileMenuOpen(false)}
                className="h-8 w-8"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex-1 overflow-hidden">{syllabusContent}</div>
          </div>
          <div
            className="flex-1 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Lesson Content */}
      <div className="flex-1 min-w-0">
        {/* Lesson Sub-Toolbar */}
        <div className="sticky top-16 z-20 px-4 sm:px-8 py-2.5 border-b border-border bg-background flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {course && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setSidebarOpen((v) => !v)}
                  className="hidden lg:inline-flex h-8 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer gap-1.5"
                >
                  {sidebarOpen ? (
                    <PanelLeftClose className="h-4 w-4" />
                  ) : (
                    <PanelLeftOpen className="h-4 w-4" />
                  )}
                  <span>{sidebarOpen ? "Hide menu" : "Syllabus"}</span>
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setMobileMenuOpen(true)}
                  className="lg:hidden h-8 px-2.5 text-xs border-border gap-1.5"
                >
                  <Menu className="h-3.5 w-3.5" />
                  <span>Lessons</span>
                </Button>
              </>
            )}

            <span className="text-xs text-muted-foreground truncate hidden sm:inline">
              {lesson.category} / <strong className="text-foreground">{lesson.subcategory}</strong>
            </span>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setAiDialogOpen(true)}
            className="h-8 px-3 rounded-md border-border bg-surface-2 text-text-secondary hover:bg-surface-2 text-xs font-semibold cursor-pointer gap-1.5 shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Ask AI</span>
          </Button>
        </div>

        {/* Reading & Video Area */}
        <article className="max-w-4xl mx-auto px-4 sm:px-8 py-8 space-y-6">
          {/* Header */}
          <div className="space-y-3 pb-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="text-xs font-semibold bg-surface-2 text-text-secondary border-border"
              >
                {lesson.subcategory}
              </Badge>
              <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {lesson.estimated_minutes} min read
              </span>
              {isCompleted && (
                <Badge className="bg-success-subtle text-success text-xs font-semibold gap-1">
                  <CheckCircle2 className="h-3 w-3" /> Completed
                </Badge>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-semibold text-foreground">
              {lesson.title}
            </h1>

            {lesson.summary && (
              <p className="text-sm text-muted-foreground leading-relaxed">{lesson.summary}</p>
            )}
          </div>

          {/* Dedicated Hero Video Player (if video_url is set on lesson) */}
          {videoEmbed && (
            <div className="rounded-lg overflow-hidden bg-surface-2">
              <div className="px-4 py-2 bg-surface-1 border-b border-border flex items-center gap-2 text-xs font-semibold text-foreground">
                <Film className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Lesson training video</span>
              </div>
              <div className="aspect-video w-full bg-black">
                {videoEmbed.type === "video" ? (
                  <video controls preload="metadata" className="w-full h-full" src={videoEmbed.src} />
                ) : (
                  <iframe
                    src={videoEmbed.src}
                    title={lesson.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                )}
              </div>
            </div>
          )}

          {/* Markdown Body */}
          <div className="rounded-lg border border-border bg-surface-1 p-6 sm:p-8">
            <PlaybookContentRenderer content={lesson.content} />
          </div>

          {/* Attachments / Downloads */}
          {lesson.attachments && lesson.attachments.length > 0 && (
            <div className="rounded-lg border border-border bg-surface-1 p-5 space-y-3">
              <h3 className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <FileDown className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Downloads &amp; resources</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {lesson.attachments.map((att: any, idx: number) => (
                  <a
                    key={idx}
                    href={att.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-3 rounded-md bg-surface-2 hover:bg-surface-3 border border-border hover:border-text-muted flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="text-xs font-semibold text-foreground truncate">
                      {att.name}
                    </span>
                    <FileDown className="h-4 w-4 text-muted-foreground shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* End-of-Section Quiz Callout (if this is the last lesson in a section with a quiz) */}
          {sectionQuiz && (
            <div className="rounded-lg border border-border bg-surface-1 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="h-11 w-11 rounded-lg bg-surface-2 flex items-center justify-center text-muted-foreground shrink-0">
                  <ClipboardCheck className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-accent">
                    Section knowledge check
                  </p>
                  <h4 className="text-base font-semibold text-foreground">{sectionQuiz.title}</h4>
                  <p className="text-xs text-muted-foreground">
                    {sectionQuiz.question_count} questions • pass with {sectionQuiz.passing_score}%
                    {sectionQuiz.passed ? ` • Passed (${sectionQuiz.best_score}%)` : ""}
                  </p>
                </div>
              </div>
              <Button
                onClick={() => setActiveQuizId(sectionQuiz.id)}
                className="h-9 px-4 bg-primary hover:bg-primary-hover text-primary-foreground font-semibold text-xs cursor-pointer shrink-0"
              >
                {sectionQuiz.passed ? "Retake / review quiz" : "Take section quiz"}
              </Button>
            </div>
          )}

          {/* Bottom Navigation & Complete Action Bar */}
          <div className="pt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div>
              {prevLesson ? (
                <Link to="/playbooks/$slug" params={{ slug: prevLesson.slug }}>
                  <Button
                    variant="outline"
                    className="w-full sm:w-auto h-10 px-4 text-xs border-border bg-surface-1 hover:bg-surface-2 cursor-pointer gap-1.5"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span className="truncate max-w-[180px]">Prev: {prevLesson.title}</span>
                  </Button>
                </Link>
              ) : (
                <Link to="/playbooks" search={course ? { course: course.slug } : {}}>
                  <Button
                    variant="outline"
                    className="w-full sm:w-auto h-10 px-4 text-xs border-border bg-surface-1 cursor-pointer gap-1.5"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Course overview</span>
                  </Button>
                </Link>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              {isCompleted && (
                <Button
                  variant="outline"
                  disabled={savingComplete}
                  onClick={() => handleToggleComplete(false)}
                  className="h-10 px-4 text-xs border-success-line bg-success-subtle text-success hover:bg-success-subtle cursor-pointer gap-1.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Completed</span>
                </Button>
              )}

              {nextLesson ? (
                <Button
                  disabled={savingComplete}
                  onClick={() => handleToggleComplete(true)}
                  className="h-10 px-5 bg-primary hover:bg-primary-hover text-primary-foreground font-semibold text-xs cursor-pointer gap-1.5"
                >
                  {savingComplete ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span className="truncate max-w-[220px]">
                    {isCompleted ? `Next: ${nextLesson.title}` : "Mark complete & continue"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </Button>
              ) : (
                <Button
                  disabled={savingComplete}
                  onClick={() => handleToggleComplete(true)}
                  className="h-10 px-5 bg-success hover:bg-success text-on-status font-semibold text-xs cursor-pointer gap-1.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isCompleted ? "Course finished ✓" : "Complete final lesson"}</span>
                </Button>
              )}
            </div>
          </div>
        </article>
      </div>

      {/* Floating Ask AI Modal */}
      <Dialog open={aiDialogOpen} onOpenChange={setAiDialogOpen}>
        <DialogContent className="max-w-3xl w-[95vw] p-0 bg-transparent border-0 shadow-none">
          <DialogHeader className="sr-only">
            <DialogTitle>Ask MSREG playbooks AI</DialogTitle>
          </DialogHeader>
          <PlaybookAiAssistant
            compact
            agentEmail={learnerEmail}
            agentName={learnerName}
            onNavigateLesson={(targetSlug) => {
              setAiDialogOpen(false);
              navigate({ to: "/playbooks/$slug", params: { slug: targetSlug } });
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Section Quiz Player */}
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
