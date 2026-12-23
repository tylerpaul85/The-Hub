import { useState, useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { Share2, CheckCircle2, Clock, Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PlaybookContentRenderer } from "@/components/playbooks/playbook-content-renderer";
import { CourseSidebarContents } from "@/components/playbooks/course-sidebar-contents";
import { acknowledgePlaybookFn, type AgentPlaybookDetail } from "@/lib/playbooks.functions";
import { useAgentAuth } from "@/hooks/use-agent-auth";

interface AgentPlaybookDetailProps {
  playbook: AgentPlaybookDetail;
  onAcknowledged?: () => void;
}

export function AgentPlaybookDetailView({ playbook, onAcknowledged }: AgentPlaybookDetailProps) {
  const { agent } = useAgentAuth();
  const [isAcknowledged, setIsAcknowledged] = useState(playbook.acknowledged);
  const [acknowledgedAt, setAcknowledgedAt] = useState<string | null>(playbook.acknowledged_at || null);
  const [isSubmittingAck, setIsSubmittingAck] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  const handleCopyLink = () => {
    if (typeof window === "undefined") return;
    const url = window.location.href;
    navigator.clipboard.writeText(url);
    setIsCopied(true);
    toast.success("Playbook link copied! Ready to share via text or Slack.");
    setTimeout(() => setIsCopied(false), 2500);
  };

  const handleAcknowledge = async () => {
    if (!agent) {
      toast.error("Please sign in to record your acknowledgment.");
      return;
    }

    if (isAcknowledged) return;

    setIsSubmittingAck(true);
    try {
      const res = await acknowledgePlaybookFn({
        data: {
          playbookId: playbook.id,
          agentId: agent.id,
        },
      });

      setIsAcknowledged(true);
      setAcknowledgedAt(res.acknowledged_at);
      toast.success("Lesson marked as complete! Certification progress updated.");
      if (onAcknowledged) onAcknowledged();
    } catch (err: any) {
      toast.error(err.message || "Failed to record completion.");
    } finally {
      setIsSubmittingAck(false);
    }
  };

  const formattedAckDate = useMemo(() => {
    if (!acknowledgedAt) return null;
    try {
      return new Date(acknowledgedAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return acknowledgedAt;
    }
  }, [acknowledgedAt]);

  const modulePlaybooks = playbook.module_playbooks || [];
  const allPlaybooks = playbook.all_playbooks || [];

  return (
    <div className="space-y-6 pb-20 md:pb-12">
      {/* Top Breadcrumb Bar matching Image 3 */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground pb-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Link to="/agents" className="hover:text-foreground transition-colors">
            Home
          </Link>
          <span className="text-muted-foreground">&gt;</span>
          <Link to="/playbooks" className="hover:text-foreground transition-colors">
            Courses
          </Link>
          <span className="text-muted-foreground">&gt;</span>
          <Link to="/playbooks" className="font-semibold text-foreground hover:text-accent transition-colors">
            Listing agent certification
          </Link>
          <span className="text-muted-foreground">&gt;</span>
          <span className="text-accent font-semibold truncate max-w-[200px] sm:max-w-xs">{playbook.title}</span>
        </div>

        {/* Share Button */}
        <Button
          variant="outline"
          size="sm"
          onClick={handleCopyLink}
          className="h-8 px-3 text-xs border-border bg-surface-1 hover:bg-surface-2 rounded-md cursor-pointer"
        >
          {isCopied ? (
            <>
              <Check className="h-3.5 w-3.5 text-success mr-1.5" />
              <span className="text-success font-semibold">Link copied</span>
            </>
          ) : (
            <>
              <Share2 className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
              <span>Share link</span>
            </>
          )}
        </Button>
      </div>

      {/* Main Two-Column Learning Layout (matching Image 3) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Lesson Content (70% width on desktop) */}
        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-lg border border-border bg-surface-1 p-6 sm:p-8 lg:p-10 space-y-6">
            {/* Header / About this Lesson */}
            <div className="space-y-2 pb-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-accent px-2.5 py-0.5 rounded-md bg-accent-subtle">
                  {playbook.category}
                </span>

                {isAcknowledged && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-success bg-success-subtle px-2.5 py-0.5 rounded-md">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Completed {formattedAckDate ? `(${formattedAckDate})` : ""}</span>
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-semibold text-foreground">
                {playbook.title}
              </h1>

              <div className="flex items-center gap-2 pt-1 text-xs text-muted-foreground font-medium">
                <span>About this Lesson</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  <span>{playbook.read_time_minutes} min read</span>
                </span>
                <span>•</span>
                <span>By {playbook.owner}</span>
              </div>
            </div>

            {/* Markdown Content & Media */}
            <div className="pt-2">
              <PlaybookContentRenderer content={playbook.content} />
            </div>

            {/* Bottom Full-Width "Mark As Complete" Button (matching Image 3) */}
            <div className="pt-8 space-y-3">
              {isAcknowledged ? (
                <div className="w-full h-12 rounded-lg bg-success-subtle text-success font-semibold text-sm flex items-center justify-center gap-2">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>Completed on {formattedAckDate || "today"} — Lesson verified</span>
                </div>
              ) : (
                <Button
                  onClick={handleAcknowledge}
                  disabled={isSubmittingAck}
                  className="w-full h-12 rounded-md bg-primary text-primary-foreground hover:bg-primary-hover font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  <span>{isSubmittingAck ? "Recording progress..." : "Mark as complete"}</span>
                </Button>
              )}

              <p className="text-center text-xs text-muted-foreground">
                {isAcknowledged
                  ? "You have completed this lesson. Progress has been logged in your MSREG Certification record."
                  : `Signed in as ${agent?.full_name || "MSREG Agent"}. Click "Mark As Complete" to log your progress.`}
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Course Contents Sidebar (matching Image 3) */}
        <div className="lg:col-span-4 sticky top-20">
          <CourseSidebarContents
            currentPlaybook={playbook}
            modulePlaybooks={modulePlaybooks}
            allPlaybooks={allPlaybooks}
          />
        </div>
      </div>
    </div>
  );
}
