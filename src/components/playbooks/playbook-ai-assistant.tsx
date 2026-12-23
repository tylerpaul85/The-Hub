import { useState, useRef, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Sparkles,
  Send,
  BookOpen,
  ArrowRight,
  RotateCcw,
  CheckCircle2,
  Loader2,
  MessageSquare,
} from "lucide-react";
import { toast } from "sonner";
import { askPlaybooksAiFn, type AiPlaybookAnswer } from "@/lib/playbooks-lms.functions";
import { PlaybookContentRenderer } from "./playbook-content-renderer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  ai?: AiPlaybookAnswer;
}

interface PlaybookAiAssistantProps {
  agentEmail?: string;
  agentName?: string;
  compact?: boolean;
  initialQuestion?: string;
  onNavigateLesson?: (slug: string) => void;
}

const STARTER_PROMPTS = [
  "What is our 10 day blitz?",
  "How do we run a Mega Open House?",
  "What is our morning schedule & daily standard?",
  "How do I handle a commission objection?",
  "What are the steps for a new buyer consultation?",
];

export function PlaybookAiAssistant({
  agentEmail,
  agentName,
  compact = false,
  initialQuestion,
  onNavigateLesson,
}: PlaybookAiAssistantProps) {
  const askFn = useServerFn(askPlaybooksAiFn);
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const initialTriggered = useRef(false);

  const submitQuestion = async (rawQ: string) => {
    const q = rawQ.trim();
    if (!q || isLoading) return;

    const history = turns.slice(-6).map((t) => ({
      role: t.role,
      content: t.role === "assistant" && t.ai ? t.ai.answer_markdown : t.text,
    }));

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: "user",
      text: q,
    };

    setTurns((prev) => [...prev, userTurn]);
    setQuestion("");
    setIsLoading(true);

    try {
      const answer = await askFn({
        data: {
          question: q,
          history,
          agentEmail,
          agentName,
        },
      });

      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: answer.answer_markdown,
          ai: answer,
        },
      ]);
    } catch (err: any) {
      toast.error(err?.message || "Unable to reach AI Playbooks Assistant right now.");
      setTurns((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: "I couldn't reach the AI assistant right now. Please try again in a moment or search the courses directly.",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuestion && !initialTriggered.current) {
      initialTriggered.current = true;
      submitQuestion(initialQuestion);
    }
  }, [initialQuestion]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns, isLoading]);

  return (
    <div
      className={`rounded-lg border border-border bg-surface-1 overflow-hidden flex flex-col ${
        compact ? "max-h-[70vh]" : ""
      }`}
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-border bg-surface-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-surface-2 flex items-center justify-center text-muted-foreground shrink-0">
            <Sparkles className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <span>Ask MSREG playbooks AI</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-accent-subtle text-accent">
                Reads all courses
              </span>
            </h3>
            <p className="text-xs text-muted-foreground">
              Ask anything about scripts, checklists, blitzes, open houses, or team SOPs — instant cited answers.
            </p>
          </div>
        </div>

        {turns.length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setTurns([])}
            className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer gap-1"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">New chat</span>
          </Button>
        )}
      </div>

      {/* Conversation Body */}
      <div
        className={`p-4 sm:p-5 space-y-4 overflow-y-auto ${
          compact ? "flex-1 min-h-[260px]" : turns.length > 0 ? "max-h-[540px]" : ""
        }`}
      >
        {turns.length === 0 ? (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-muted-foreground">
              Popular questions agents ask
            </p>
            <div className="flex flex-wrap gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => submitQuestion(prompt)}
                  disabled={isLoading}
                  className="text-left text-xs px-3 py-2 rounded-md bg-surface-2 hover:bg-surface-3 border border-border hover:border-text-muted text-foreground hover:text-accent transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <MessageSquare className="h-3 w-3 text-muted-foreground shrink-0" />
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {turns.map((turn) =>
              turn.role === "user" ? (
                <div key={turn.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-md rounded-tr-sm px-4 py-2.5 bg-primary text-primary-foreground font-semibold text-sm">
                    {turn.text}
                  </div>
                </div>
              ) : (
                <div key={turn.id} className="space-y-3">
                  <div className="rounded-lg rounded-tl-sm bg-surface-2 p-4 sm:p-5 space-y-4">
                    {/* Answer Markdown */}
                    <PlaybookContentRenderer content={turn.text} />

                    {/* Key Takeaways */}
                    {turn.ai?.key_takeaways && turn.ai.key_takeaways.length > 0 && (
                      <div className="rounded-lg bg-accent-subtle p-3.5 space-y-2">
                        <p className="text-xs font-semibold text-accent flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Key takeaways</span>
                        </p>
                        <ul className="space-y-1">
                          {turn.ai.key_takeaways.map((tk, i) => (
                            <li
                              key={i}
                              className="text-xs text-foreground flex items-start gap-2"
                            >
                              <span className="text-accent font-semibold">•</span>
                              <span>{tk}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Source Lesson Cards */}
                    {turn.ai?.sources && turn.ai.sources.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <p className="text-xs font-semibold text-muted-foreground">
                          Cited from MSREG playbooks
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {turn.ai.sources.map((src) =>
                            onNavigateLesson ? (
                              <button
                                key={src.id}
                                type="button"
                                onClick={() => onNavigateLesson(src.slug)}
                                className="text-left p-2.5 rounded-md bg-surface-1 hover:bg-surface-2 border border-border hover:border-text-muted transition-colors cursor-pointer flex items-center justify-between gap-2 group"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-accent truncate">
                                    {src.course}
                                  </p>
                                  <p className="text-xs font-semibold text-foreground group-hover:text-accent truncate">
                                    {src.title}
                                  </p>
                                </div>
                                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-accent shrink-0" />
                              </button>
                            ) : (
                              <Link
                                key={src.id}
                                to="/playbooks/$slug"
                                params={{ slug: src.slug }}
                                className="p-2.5 rounded-md bg-surface-1 hover:bg-surface-2 border border-border hover:border-text-muted transition-colors flex items-center justify-between gap-2 group"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-accent truncate">
                                    {src.course}
                                  </p>
                                  <p className="text-xs font-semibold text-foreground group-hover:text-accent truncate">
                                    {src.title}
                                  </p>
                                </div>
                                <BookOpen className="h-3.5 w-3.5 text-muted-foreground group-hover:text-accent shrink-0" />
                              </Link>
                            ),
                          )}
                        </div>
                      </div>
                    )}

                    {/* Suggested Follow-ups */}
                    {turn.ai?.suggested_followups && turn.ai.suggested_followups.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {turn.ai.suggested_followups.map((fu, i) => (
                          <button
                            key={i}
                            type="button"
                            disabled={isLoading}
                            onClick={() => submitQuestion(fu)}
                            className="text-xs px-2.5 py-1 rounded-md bg-surface-1 hover:bg-surface-2 border border-border hover:border-text-muted text-muted-foreground hover:text-accent transition-colors cursor-pointer"
                          >
                            {fu}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ),
            )}

            {isLoading && (
              <div className="flex items-center gap-2.5 text-xs text-muted-foreground p-3 rounded-lg bg-surface-2 w-fit">
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
                <span>Searching MSREG playbooks &amp; courses...</span>
              </div>
            )}

            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
        className="p-3 sm:p-4 border-t border-border bg-surface-1 flex items-center gap-2"
      >
        <Input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder='Ask anything... e.g. "What is our 10 day blitz?" or "How do I run a buyer consult?"'
          disabled={isLoading}
          className="flex-1 h-10 rounded-md text-sm"
        />
        <Button
          type="submit"
          disabled={isLoading || question.trim().length < 2}
          className="h-10 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground font-semibold text-xs cursor-pointer shrink-0 gap-1.5"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          <span>Ask AI</span>
        </Button>
      </form>
    </div>
  );
}
