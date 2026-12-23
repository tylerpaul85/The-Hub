import { Link, useNavigate } from "@tanstack/react-router";
import { CheckCircle2, ChevronLeft, ChevronRight, User, ShieldCheck } from "lucide-react";
import type { AgentPlaybookDetail, AgentPlaybookItem } from "@/lib/playbooks.functions";
import { PlaybookThumbnail } from "@/components/playbooks/playbook-thumbnail";
import { Button } from "@/components/ui/button";

interface CourseSidebarContentsProps {
  currentPlaybook: AgentPlaybookDetail;
  modulePlaybooks: AgentPlaybookItem[];
  allPlaybooks: AgentPlaybookItem[];
}

export function CourseSidebarContents({
  currentPlaybook,
  modulePlaybooks,
  allPlaybooks,
}: CourseSidebarContentsProps) {
  const navigate = useNavigate();

  // Find index in the current module
  const currentModuleIndex = modulePlaybooks.findIndex((p) => p.id === currentPlaybook.id);

  // Find overall index across all playbooks in the course
  const currentGlobalIndex = allPlaybooks.findIndex((p) => p.id === currentPlaybook.id);

  const prevPlaybook = currentGlobalIndex > 0 ? allPlaybooks[currentGlobalIndex - 1] : null;
  const nextPlaybook =
    currentGlobalIndex >= 0 && currentGlobalIndex < allPlaybooks.length - 1
      ? allPlaybooks[currentGlobalIndex + 1]
      : null;

  return (
    <div className="space-y-6">
      {/* Course Contents Card (matching Image 3 right sidebar) */}
      <div className="rounded-lg border border-border bg-surface-1 overflow-hidden">
        {/* Card Header */}
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">Course contents</h3>
          <span className="text-xs font-semibold text-muted-foreground bg-surface-2 px-2.5 py-0.5 rounded-md">
            {modulePlaybooks.length} {modulePlaybooks.length === 1 ? "Lesson" : "Lessons"}
          </span>
        </div>

        {/* Numbered Lessons List */}
        <div className="divide-y divide-border">
          {modulePlaybooks.map((item, idx) => {
            const isCurrent = item.id === currentPlaybook.id;

            return (
              <Link
                key={item.id}
                to="/playbooks/$slug"
                params={{ slug: item.slug }}
                className={`p-3.5 flex items-center gap-3 transition-colors ${
                  isCurrent
                    ? "bg-accent-subtle border-l-4 border-accent text-foreground"
                    : "hover:bg-surface-2 text-muted-foreground hover:text-foreground"
                }`}
              >
                {/* Lesson Number */}
                <span
                  className={`text-xs tabular-nums font-semibold w-4 text-center shrink-0 ${
                    isCurrent ? "text-accent" : "text-muted-foreground"
                  }`}
                >
                  {idx + 1}
                </span>

                {/* Thumbnail */}
                <div className="w-16 shrink-0">
                  <PlaybookThumbnail
                    size="sm"
                    title={item.title}
                    category={item.category}
                    className="w-full"
                  />
                </div>

                {/* Lesson Title & Checkmark */}
                <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-semibold truncate ${
                      isCurrent ? "text-foreground font-semibold" : ""
                    }`}
                  >
                    {item.title}
                  </span>

                  {item.acknowledged && (
                    <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
                  )}
                </div>
              </Link>
            );
          })}
        </div>

        {/* Previous / Next Lesson Footer Buttons (matching Image 3) */}
        <div className="p-4 bg-surface-2 border-t border-border grid grid-cols-2 gap-2.5">
          <Button
            variant="outline"
            size="sm"
            disabled={!prevPlaybook}
            onClick={() => {
              if (prevPlaybook) {
                navigate({ to: "/playbooks/$slug", params: { slug: prevPlaybook.slug } });
              }
            }}
            className="h-9 text-xs rounded-md border-border bg-surface-1 hover:bg-surface-2 cursor-pointer font-semibold"
          >
            <ChevronLeft className="h-3.5 w-3.5 mr-1" />
            <span>Previous</span>
          </Button>

          <Button
            size="sm"
            disabled={!nextPlaybook}
            onClick={() => {
              if (nextPlaybook) {
                navigate({ to: "/playbooks/$slug", params: { slug: nextPlaybook.slug } });
              }
            }}
            className="h-9 text-xs rounded-md bg-primary text-primary-foreground hover:bg-primary-hover font-semibold cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5 ml-1" />
          </Button>
        </div>
      </div>

      {/* Instructor Box (matching Image 3) */}
      <div className="rounded-lg border border-border bg-surface-1 p-5 space-y-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground pb-2">
          <User className="h-4 w-4 text-muted-foreground" />
          <span>Instructor</span>
        </div>

        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-lg bg-surface-1 border border-border flex items-center justify-center text-foreground font-semibold text-sm shrink-0">
            MS
          </div>

          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5">
              <h4 className="text-sm font-semibold text-foreground truncate">Matt Smith</h4>
              <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            </div>
            <p className="text-xs text-muted-foreground truncate">
              Founder &amp; CEO, MSREG
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
