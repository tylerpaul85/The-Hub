import { useState, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  XCircle,
  Trophy,
  RotateCcw,
  ClipboardCheck,
  Loader2,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getQuizForLearnerFn, submitQuizAttemptFn } from "@/lib/playbooks-lms.functions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface PlaybookQuizPlayerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quizId: string | null;
  agentEmail?: string;
  agentName?: string;
  agentId?: string | null;
  onCompleted?: (passed: boolean, scorePercent: number) => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

export function PlaybookQuizPlayerDialog({
  open,
  onOpenChange,
  quizId,
  agentEmail,
  agentName,
  agentId,
  onCompleted,
}: PlaybookQuizPlayerDialogProps) {
  const loadQuizFn = useServerFn(getQuizForLearnerFn);
  const submitFn = useServerFn(submitQuizAttemptFn);

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [quizData, setQuizData] = useState<any>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    if (!open || !quizId) return;
    setLoading(true);
    setResult(null);
    setAnswers({});
    loadQuizFn({ data: { quizId, agentEmail } })
      .then((res) => setQuizData(res))
      .catch((err) => toast.error(err?.message || "Failed to load quiz"))
      .finally(() => setLoading(false));
  }, [open, quizId, agentEmail]);

  const questions: any[] = quizData?.questions || [];
  const answeredCount = questions.filter((q) => answers[q.id] !== undefined).length;
  const allAnswered = questions.length > 0 && answeredCount === questions.length;

  const handleSubmit = async () => {
    if (!quizId || !allAnswered) return;
    if (!agentEmail) {
      toast.error("Please sign in with your MSREG email to submit quiz scores.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitFn({
        data: {
          quizId,
          agentEmail,
          agentName,
          agentId: agentId || null,
          answers,
        },
      });
      setResult(res);
      if (res.passed) {
        toast.success(`Quiz passed! You scored ${res.score_percent}%`);
      } else {
        toast.info(`You scored ${res.score_percent}%. Passing score is ${res.passing_score}%.`);
      }
      onCompleted?.(res.passed, res.score_percent);
    } catch (err: any) {
      toast.error(err?.message || "Failed to submit quiz");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetake = () => {
    setResult(null);
    setAnswers({});
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[95vw] max-h-[90vh] p-0 flex flex-col bg-surface-1 border border-border rounded-2xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border bg-surface-2/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-gold/15 border border-gold/30 flex items-center justify-center text-gold shrink-0">
              <ClipboardCheck className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <DialogHeader className="text-left space-y-0">
                <DialogTitle className="text-base font-bold text-foreground truncate">
                  {quizData?.quiz?.title || "Section Quiz"}
                </DialogTitle>
              </DialogHeader>
              {quizData?.quiz && (
                <p className="text-[11px] text-muted-foreground">
                  {quizData.quiz.section_name} • Passing score: {quizData.quiz.passing_score}% •{" "}
                  {questions.length} {questions.length === 1 ? "question" : "questions"}
                </p>
              )}
            </div>
          </div>

          {quizData?.best_score !== null && quizData?.best_score !== undefined && !result && (
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-full border shrink-0 ${
                quizData.passed
                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-400 border-amber-500/30"
              }`}
            >
              Best: {quizData.best_score}%
            </span>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading ? (
            <div className="py-16 text-center space-y-2">
              <Loader2 className="h-7 w-7 animate-spin text-gold mx-auto" />
              <p className="text-xs text-muted-foreground">Loading quiz questions...</p>
            </div>
          ) : !quizData ? (
            <p className="text-sm text-muted-foreground text-center py-12">Quiz unavailable.</p>
          ) : result ? (
            <div className="space-y-5">
              {/* Score Result Banner */}
              <div
                className={`rounded-2xl p-5 border flex flex-col sm:flex-row items-center justify-between gap-4 ${
                  result.passed
                    ? "bg-emerald-500/10 border-emerald-500/35"
                    : "bg-amber-500/10 border-amber-500/35"
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={`h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      result.passed
                        ? "bg-emerald-500/20 text-emerald-400"
                        : "bg-amber-500/20 text-amber-400"
                    }`}
                  >
                    {result.passed ? (
                      <Trophy className="h-6 w-6" />
                    ) : (
                      <AlertCircle className="h-6 w-6" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-lg font-extrabold text-foreground">
                      {result.passed ? "Quiz Passed!" : "Not Quite Yet"}
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      You got <strong>{result.correct_count}</strong> out of{" "}
                      <strong>{result.total_questions}</strong> right ({result.score_percent}%).
                      Passing threshold is {result.passing_score}%.
                    </p>
                  </div>
                </div>

                <div className="text-3xl font-black text-foreground tabular-nums">
                  {result.score_percent}%
                </div>
              </div>

              {/* Per-Question Review */}
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Answer Review
                </p>
                {result.review.map((r: any, idx: number) => (
                  <div
                    key={r.question_id}
                    className={`rounded-xl p-4 border space-y-2.5 ${
                      r.is_correct
                        ? "bg-emerald-500/[0.04] border-emerald-500/25"
                        : "bg-rose-500/[0.05] border-rose-500/30"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">
                        {idx + 1}. {r.question_text}
                      </p>
                      {r.is_correct ? (
                        <CheckCircle2 className="h-4.5 w-4.5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="h-4.5 w-4.5 text-rose-400 shrink-0 mt-0.5" />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      {r.options.map((opt: string, oIdx: number) => {
                        const isCorrectOpt = oIdx === r.correct_index;
                        const isPicked = oIdx === r.selected_index;
                        return (
                          <div
                            key={oIdx}
                            className={`px-3 py-2 rounded-lg text-xs border flex items-center justify-between ${
                              isCorrectOpt
                                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200 font-semibold"
                                : isPicked
                                  ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                                  : "bg-surface-2/40 border-border/50 text-muted-foreground"
                            }`}
                          >
                            <span>
                              <strong className="mr-2">{OPTION_LETTERS[oIdx] || oIdx + 1}.</strong>
                              {opt}
                            </span>
                            {isCorrectOpt && (
                              <span className="text-[10px] uppercase font-bold text-emerald-300">
                                Correct
                              </span>
                            )}
                            {isPicked && !isCorrectOpt && (
                              <span className="text-[10px] uppercase font-bold text-rose-300">
                                Your answer
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {r.explanation && (
                      <p className="text-xs text-muted-foreground bg-surface-2/60 p-2.5 rounded-lg border border-border/60">
                        <strong className="text-gold">Why: </strong>
                        {r.explanation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {quizData.quiz.description && (
                <p className="text-xs text-muted-foreground leading-relaxed bg-surface-2/50 p-3.5 rounded-xl border border-border/60">
                  {quizData.quiz.description}
                </p>
              )}

              {!agentEmail && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>
                    Sign in with your MSREG Google account in the top bar so your quiz score is saved to your progress.
                  </span>
                </div>
              )}

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>
                    Answered {answeredCount} of {questions.length}
                  </span>
                  <span>
                    {questions.length > 0
                      ? Math.round((answeredCount / questions.length) * 100)
                      : 0}
                    %
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                  <div
                    className="h-full bg-gold transition-all duration-300"
                    style={{
                      width: `${questions.length > 0 ? (answeredCount / questions.length) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              {/* Question Cards */}
              <div className="space-y-4">
                {questions.map((q: any, idx: number) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-border/80 bg-surface-2/30 p-4 space-y-3"
                  >
                    <p className="text-sm font-bold text-foreground">
                      <span className="text-gold mr-1.5">Q{idx + 1}.</span>
                      {q.question_text}
                    </p>

                    <div className="space-y-2">
                      {q.options.map((opt: string, oIdx: number) => {
                        const selected = answers[q.id] === oIdx;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: oIdx }))}
                            className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm transition-all cursor-pointer flex items-center gap-3 ${
                              selected
                                ? "bg-gold/15 border-gold text-foreground font-semibold shadow-xs"
                                : "bg-surface-1 border-border/70 text-foreground/85 hover:border-gold/40 hover:bg-surface-2/60"
                            }`}
                          >
                            <span
                              className={`h-6 w-6 rounded-lg text-[11px] font-bold flex items-center justify-center shrink-0 border ${
                                selected
                                  ? "bg-gold text-navy border-gold"
                                  : "bg-surface-2 text-muted-foreground border-border"
                              }`}
                            >
                              {OPTION_LETTERS[oIdx] || oIdx + 1}
                            </span>
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-border bg-surface-2/50 flex items-center justify-between gap-3 shrink-0">
          {result ? (
            <>
              <div>
                {quizData?.quiz?.allow_retakes && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRetake}
                    className="h-9 text-xs border-border cursor-pointer gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Retake Quiz</span>
                  </Button>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="h-9 px-4 bg-gold hover:bg-gold/90 text-navy font-bold text-xs cursor-pointer gap-1.5"
              >
                <span>Done</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="h-9 text-xs text-muted-foreground"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!allAnswered || submitting || !agentEmail}
                onClick={handleSubmit}
                className="h-9 px-5 bg-gold hover:bg-gold/90 text-navy font-bold text-xs cursor-pointer gap-1.5"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                <span>{submitting ? "Grading..." : "Submit Quiz"}</span>
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
