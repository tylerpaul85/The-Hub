import { useState, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ClipboardCheck,
  Plus,
  Trash2,
  Save,
  Loader2,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { toast } from "sonner";
import {
  upsertQuizWithQuestionsFn,
  deleteQuizFn,
  type PlaybookQuizRecord,
} from "@/lib/playbooks-lms.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface DraftQuestion {
  question_text: string;
  question_type: "multiple_choice" | "true_false";
  options: string[];
  correct_option_index: number;
  explanation: string;
}

interface PlaybookQuizEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categoryId?: string | null;
  productName: string;
  sectionName: string;
  existingQuiz: PlaybookQuizRecord | null;
  onSaved: () => void;
}

function emptyQuestion(): DraftQuestion {
  return {
    question_text: "",
    question_type: "multiple_choice",
    options: ["", "", "", ""],
    correct_option_index: 0,
    explanation: "",
  };
}

export function PlaybookQuizEditorDialog({
  open,
  onOpenChange,
  categoryId,
  productName,
  sectionName,
  existingQuiz,
  onSaved,
}: PlaybookQuizEditorDialogProps) {
  const upsertFn = useServerFn(upsertQuizWithQuestionsFn);
  const removeFn = useServerFn(deleteQuizFn);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [passingScore, setPassingScore] = useState(80);
  const [requiredToAdvance, setRequiredToAdvance] = useState(false);
  const [allowRetakes, setAllowRetakes] = useState(true);
  const [published, setPublished] = useState(true);
  const [questions, setQuestions] = useState<DraftQuestion[]>([emptyQuestion()]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (existingQuiz) {
      setTitle(existingQuiz.title);
      setDescription(existingQuiz.description || "");
      setPassingScore(existingQuiz.passing_score ?? 80);
      setRequiredToAdvance(Boolean(existingQuiz.required_to_advance));
      setAllowRetakes(existingQuiz.allow_retakes ?? true);
      setPublished(existingQuiz.published ?? true);
      setQuestions(
        existingQuiz.questions.length > 0
          ? existingQuiz.questions.map((q) => ({
              question_text: q.question_text,
              question_type: q.question_type,
              options: q.options.length >= 2 ? [...q.options] : ["", ""],
              correct_option_index: q.correct_option_index ?? 0,
              explanation: q.explanation || "",
            }))
          : [emptyQuestion()],
      );
    } else {
      setTitle(`${sectionName.replace(/^\d+\s*/, "")} Knowledge Check`);
      setDescription("Quick check to reinforce the key takeaways from this section.");
      setPassingScore(80);
      setRequiredToAdvance(false);
      setAllowRetakes(true);
      setPublished(true);
      setQuestions([emptyQuestion()]);
    }
  }, [open, existingQuiz, sectionName]);

  const updateQuestion = (idx: number, patch: Partial<DraftQuestion>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const changeQuestionType = (idx: number, type: "multiple_choice" | "true_false") => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== idx) return q;
        if (type === "true_false") {
          return {
            ...q,
            question_type: "true_false",
            options: ["True", "False"],
            correct_option_index: 0,
          };
        }
        return {
          ...q,
          question_type: "multiple_choice",
          options: q.options.length >= 3 ? q.options : ["", "", "", ""],
          correct_option_index: 0,
        };
      }),
    );
  };

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= questions.length) return;
    setQuestions((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(next, 0, item);
      return copy;
    });
  };

  const handleSave = async () => {
    if (!title.trim()) {
      toast.error("Please enter a quiz title");
      return;
    }

    const cleanedQuestions = questions.map((q) => {
      const validOpts = q.options.map((o) => o.trim()).filter(Boolean);
      return {
        question_text: q.question_text.trim(),
        question_type: q.question_type,
        options: validOpts,
        correct_option_index: Math.min(q.correct_option_index, Math.max(0, validOpts.length - 1)),
        explanation: q.explanation.trim() || null,
      };
    });

    for (let i = 0; i < cleanedQuestions.length; i++) {
      if (!cleanedQuestions[i].question_text) {
        toast.error(`Question ${i + 1} is missing its prompt.`);
        return;
      }
      if (cleanedQuestions[i].options.length < 2) {
        toast.error(`Question ${i + 1} needs at least 2 answer choices.`);
        return;
      }
    }

    setSaving(true);
    try {
      await upsertFn({
        data: {
          id: existingQuiz?.id,
          categoryId: categoryId || null,
          productName,
          sectionName,
          title: title.trim(),
          description: description.trim() || null,
          passingScore,
          requiredToAdvance,
          allowRetakes,
          published,
          questions: cleanedQuestions,
        },
      });
      toast.success(existingQuiz ? "Quiz updated!" : "Section quiz created!");
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to save quiz");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existingQuiz) return;
    if (!window.confirm(`Delete quiz "${existingQuiz.title}" and its attempt history?`)) return;
    setDeleting(true);
    try {
      await removeFn({ data: { quizId: existingQuiz.id } });
      toast.success("Quiz deleted");
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete quiz");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-[95vw] max-h-[92vh] p-0 flex flex-col bg-surface-1 border border-border rounded-2xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border bg-surface-2/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gold/15 border border-gold/30 flex items-center justify-center text-gold">
              <ClipboardCheck className="h-4.5 w-4.5" />
            </div>
            <div>
              <DialogHeader className="text-left space-y-0">
                <DialogTitle className="text-base font-bold text-foreground">
                  {existingQuiz ? "Edit Section Quiz" : "Add Section Quiz"}
                </DialogTitle>
              </DialogHeader>
              <p className="text-[11px] text-muted-foreground">
                {productName} • Section: <strong className="text-foreground">{sectionName}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {existingQuiz && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={deleting}
                onClick={handleDelete}
                className="h-8 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" />
                Delete
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="h-8 px-4 bg-gold hover:bg-gold/90 text-navy font-bold text-xs cursor-pointer gap-1.5"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{saving ? "Saving..." : "Save Quiz"}</span>
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Quiz Settings */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-surface-2/40 border border-border/70">
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-semibold text-muted-foreground">Quiz Title *</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Pre-Listing Mastery Check"
                className="bg-surface-1 border-border text-sm font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-muted-foreground">
                Passing Score (%)
              </Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={passingScore}
                onChange={(e) => setPassingScore(Math.max(0, Math.min(100, Number(e.target.value))))}
                className="bg-surface-1 border-border text-sm font-semibold"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-3">
              <Label className="text-xs font-semibold text-muted-foreground">
                Instructions / Description
              </Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Shown to the agent before they start the quiz..."
                className="bg-surface-1 border-border text-xs resize-none"
              />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-1 border border-border/60">
              <span className="text-xs font-medium text-foreground">Published</span>
              <Switch checked={published} onCheckedChange={setPublished} />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-1 border border-border/60">
              <span className="text-xs font-medium text-foreground">Allow Retakes</span>
              <Switch checked={allowRetakes} onCheckedChange={setAllowRetakes} />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-1 border border-border/60">
              <span className="text-xs font-medium text-foreground">Required</span>
              <Switch checked={requiredToAdvance} onCheckedChange={setRequiredToAdvance} />
            </div>
          </div>

          {/* Questions Builder */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-foreground">
                Questions ({questions.length})
              </h4>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setQuestions((prev) => [...prev, emptyQuestion()])}
                className="h-8 px-3 text-xs border-gold/40 bg-gold/10 text-gold hover:bg-gold/20 cursor-pointer gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Question</span>
              </Button>
            </div>

            {questions.map((q, qIdx) => (
              <div
                key={qIdx}
                className="rounded-xl border border-border/80 bg-surface-2/30 p-4 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-gold bg-gold/10 px-2 py-0.5 rounded border border-gold/25">
                      Question {qIdx + 1}
                    </span>
                    <select
                      value={q.question_type}
                      onChange={(e) =>
                        changeQuestionType(
                          qIdx,
                          e.target.value as "multiple_choice" | "true_false",
                        )
                      }
                      className="h-7 rounded-md border border-border bg-surface-1 px-2 text-[11px] text-foreground"
                    >
                      <option value="multiple_choice">Multiple Choice</option>
                      <option value="true_false">True / False</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={qIdx === 0}
                      onClick={() => moveQuestion(qIdx, -1)}
                      className="h-7 w-7 text-muted-foreground"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={qIdx === questions.length - 1}
                      onClick={() => moveQuestion(qIdx, 1)}
                      className="h-7 w-7 text-muted-foreground"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    {questions.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          setQuestions((prev) => prev.filter((_, i) => i !== qIdx))
                        }
                        className="h-7 w-7 text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                <Input
                  value={q.question_text}
                  onChange={(e) => updateQuestion(qIdx, { question_text: e.target.value })}
                  placeholder="Type your question here..."
                  className="bg-surface-1 border-border text-sm font-medium"
                />

                {/* Answer Options */}
                <div className="space-y-2">
                  <Label className="text-[11px] text-muted-foreground">
                    Answer Choices — click the check circle to mark the correct answer
                  </Label>
                  {q.options.map((opt, oIdx) => {
                    const isCorrect = q.correct_option_index === oIdx;
                    return (
                      <div key={oIdx} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQuestion(qIdx, { correct_option_index: oIdx })}
                          title="Mark as correct answer"
                          className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                            isCorrect
                              ? "bg-emerald-500/20 border-emerald-500 text-emerald-400"
                              : "bg-surface-1 border-border text-muted-foreground hover:border-emerald-500/50"
                          }`}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </button>

                        <Input
                          value={opt}
                          disabled={q.question_type === "true_false"}
                          onChange={(e) => {
                            const nextOpts = [...q.options];
                            nextOpts[oIdx] = e.target.value;
                            updateQuestion(qIdx, { options: nextOpts });
                          }}
                          placeholder={`Option ${oIdx + 1}`}
                          className={`flex-1 h-8 text-xs bg-surface-1 ${
                            isCorrect ? "border-emerald-500/50 font-semibold" : "border-border"
                          }`}
                        />

                        {q.question_type === "multiple_choice" && q.options.length > 2 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              const nextOpts = q.options.filter((_, i) => i !== oIdx);
                              updateQuestion(qIdx, {
                                options: nextOpts,
                                correct_option_index: Math.min(
                                  q.correct_option_index,
                                  nextOpts.length - 1,
                                ),
                              });
                            }}
                            className="h-8 w-8 text-muted-foreground hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    );
                  })}

                  {q.question_type === "multiple_choice" && q.options.length < 6 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => updateQuestion(qIdx, { options: [...q.options, ""] })}
                      className="h-7 text-[11px] text-gold hover:text-gold hover:bg-gold/10 cursor-pointer"
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      Add Choice
                    </Button>
                  )}
                </div>

                {/* Explanation */}
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">
                    Explanation (Optional — shown to agent after submitting)
                  </Label>
                  <Input
                    value={q.explanation}
                    onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                    placeholder="e.g. Per the MSREG Morning Standard, lead gen runs 8:30–11:00 AM daily."
                    className="h-8 text-xs bg-surface-1 border-border"
                  />
                </div>
              </div>
            ))}

            <Button
              type="button"
              variant="outline"
              onClick={() => setQuestions((prev) => [...prev, emptyQuestion()])}
              className="w-full h-10 border-2 border-dashed border-border hover:border-gold/50 text-xs font-semibold text-muted-foreground hover:text-gold rounded-xl cursor-pointer gap-1.5"
            >
              <Plus className="h-4 w-4" />
              <span>Add Another Question</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
