import { createFileRoute, Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import {
  Tv,
  FlaskConical,
  Wand2,
  CalendarOff,
  UserCheck,
  Bot,
  Share2,
  CalendarDays,
  ArrowUpRight,
  Zap,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/experiments/")({
  component: ExperimentsIndex,
  head: () => ({ meta: [{ title: "Experiments — MSREG Hub" }] }),
});

function ExperimentsIndex() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-8">
      <PageHeader
        title="Experiments & innovations lab"
        description="Active pilot programs, AI analytics suites, and internal operations prototypes currently in staging."
      />

      {/* Flagship Experiments Section */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-muted-foreground">
            Core operational pilots
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Duty Calendar */}
          <Link to="/duty-calendar" className="group">
            <div className="h-full bg-card border border-border rounded-lg p-5 hover:border-text-muted transition-colors duration-200 flex flex-col justify-between relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-accent-subtle rounded-bl-full pointer-events-none transition-transform" />
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <div className="p-2.5 rounded-lg bg-accent-subtle text-accent">
                    <CalendarDays className="h-5 w-5" />
                  </div>
                  <Badge className="bg-surface-2 text-text-secondary border-border text-xs font-semibold">
                    Schedule hub
                  </Badge>
                </div>
                <div className="flex items-center gap-1 font-semibold text-base text-foreground group-hover:text-accent transition-colors">
                  <span>Duty calendar</span>
                  <ArrowUpRight className="h-4 w-4 opacity-50 group-hover:opacity-100 transition-opacity" />
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed mt-2">
                  Monthly floor and phone duty schedule, assigned agents, shift trading, and coverage calendar across all team locations.
                </p>
              </div>

              <div className="pt-4 mt-4 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                <span>/duty-calendar</span>
                <span className="text-accent font-medium">Launch →</span>
              </div>
            </div>
          </Link>

          {/* Social & Meta Lab */}
          <Link to="/meta-social" className="group">
            <div className="h-full bg-card border border-border rounded-lg p-5 hover:border-text-muted transition-colors duration-200 flex flex-col justify-between relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-warning-subtle rounded-bl-full pointer-events-none transition-transform" />
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <div className="p-2.5 rounded-lg bg-warning-subtle text-warning">
                    <Share2 className="h-5 w-5" />
                  </div>
                  <Badge className="bg-warning-subtle text-warning border-warning-line text-xs font-semibold">
                    Meta Graph API
                  </Badge>
                </div>
                <div className="flex items-center gap-1 font-semibold text-base text-foreground group-hover:text-accent transition-colors">
                  <span>Social &amp; Meta publishing</span>
                  <ArrowUpRight className="h-4 w-4 opacity-50 group-hover:opacity-100 transition-opacity" />
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed mt-2">
                  Meta Graph API integration for publishing content directly to Facebook &amp; Instagram, with real-time page performance analytics.
                </p>
              </div>

              <div className="pt-4 mt-4 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                <span>/meta-social</span>
                <span className="text-accent font-medium">Launch →</span>
              </div>
            </div>
          </Link>

          {/* Agent Audit System */}
          <Link to="/admin/audit" className="group">
            <div className="h-full bg-card border border-border rounded-lg p-5 hover:border-text-muted transition-colors duration-200 flex flex-col justify-between relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-info-subtle rounded-bl-full pointer-events-none transition-transform" />
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <div className="p-2.5 rounded-lg bg-info-subtle text-info">
                    <UserCheck className="h-5 w-5" />
                  </div>
                  <Badge className="bg-info-subtle text-info border-info-line text-xs font-semibold">
                    Claude AI / FUB
                  </Badge>
                </div>
                <div className="flex items-center gap-1 font-semibold text-base text-foreground group-hover:text-accent transition-colors">
                  <span>Agent audit system</span>
                  <ArrowUpRight className="h-4 w-4 opacity-50 group-hover:opacity-100 transition-opacity" />
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed mt-2">
                  Audit agent lead handling in Follow Up Boss, grade conversation timelines against our rubric, and flag communication gaps.
                </p>
              </div>

              <div className="pt-4 mt-4 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                <span>/admin/audit</span>
                <span className="text-accent font-medium">Launch →</span>
              </div>
            </div>
          </Link>
        </div>
      </div>

      {/* Intelligence & Experimental Tools */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-muted-foreground">
            Specialized tooling &amp; prototypes
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
          {/* FUB AI Assistant */}
          <Link to="/admin/assistant" className="group">
            <div className="h-full bg-card border border-border rounded-lg p-4 hover:border-text-muted transition-colors flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="p-2 rounded-lg bg-surface-2 text-accent">
                    <Bot className="h-4 w-4" />
                  </div>
                  <span className="font-semibold text-sm text-foreground group-hover:text-accent transition-colors">
                    FUB AI assistant
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Interactive conversational analyst for Follow Up Boss metrics and pipeline health queries.
                </p>
              </div>
              <div className="mt-3 pt-2.5 text-xs tabular-nums text-muted-foreground">
                /admin/assistant
              </div>
            </div>
          </Link>

          {/* My Availability */}
          <Link to="/my-availability" className="group">
            <div className="h-full bg-card border border-border rounded-lg p-4 hover:border-text-muted transition-colors flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="p-2 rounded-lg bg-surface-2 text-muted-foreground">
                    <CalendarOff className="h-4 w-4" />
                  </div>
                  <span className="font-semibold text-sm text-foreground group-hover:text-accent transition-colors">
                    Duty availability
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Agent self-service portal to submit unavailable dates for monthly floor scheduling.
                </p>
              </div>
              <div className="mt-3 pt-2.5 text-xs tabular-nums text-muted-foreground">
                /my-availability
              </div>
            </div>
          </Link>

          {/* Live Stats TV Dashboard */}
          <Link to="/experiments/tv-dashboard" className="group">
            <div className="h-full bg-card border border-border rounded-lg p-4 hover:border-text-muted transition-colors flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="p-2 rounded-lg bg-surface-2 text-accent">
                    <Tv className="h-4 w-4" />
                  </div>
                  <span className="font-semibold text-sm text-foreground group-hover:text-accent transition-colors">
                    Office TV dashboard
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Fullscreen, auto-refreshing live activity monitor for wall displays in the office.
                </p>
              </div>
              <div className="mt-3 pt-2.5 text-xs tabular-nums text-muted-foreground">
                /experiments/tv-dashboard
              </div>
            </div>
          </Link>

          {/* Virtual Staging */}
          <Link to="/experiments/virtual-staging" className="group">
            <div className="h-full bg-card border border-border rounded-lg p-4 hover:border-text-muted transition-colors flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="p-2 rounded-lg bg-surface-2 text-accent">
                    <Wand2 className="h-4 w-4" />
                  </div>
                  <span className="font-semibold text-sm text-foreground group-hover:text-accent transition-colors">
                    Virtual staging
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Generative staging tool to dress vacant interior photos with aesthetic furniture styles.
                </p>
              </div>
              <div className="mt-3 pt-2.5 text-xs tabular-nums text-muted-foreground">
                /experiments/virtual-staging
              </div>
            </div>
          </Link>

          {/* API Diagnostics */}
          <Link to="/experiments/live-stats" className="group">
            <div className="h-full bg-card border border-border rounded-lg p-4 hover:border-text-muted transition-colors flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="p-2 rounded-lg bg-surface-2 text-muted-foreground">
                    <FlaskConical className="h-4 w-4" />
                  </div>
                  <span className="font-semibold text-sm text-foreground group-hover:text-accent transition-colors">
                    API diagnostics
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Direct connectivity probes against external endpoints for connection troubleshooting.
                </p>
              </div>
              <div className="mt-3 pt-2.5 text-xs tabular-nums text-muted-foreground">
                /experiments/live-stats
              </div>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
