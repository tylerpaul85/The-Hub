import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { ArrowLeft, BookOpen, LogIn, Settings2, UserCheck } from "lucide-react";
import logo from "@/assets/msreg-logo.png";
import { useAgentAuth } from "@/hooks/use-agent-auth";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/playbooks")({
  ssr: false,
  component: PlaybooksPortalLayout,
  head: () => ({
    meta: [
      { title: "Courses & Playbooks — Matt Smith Real Estate Group" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function PlaybooksPortalLayout() {
  const { agent, signInWithGoogle } = useAgentAuth();
  const { user, isAdmin } = useAuth();

  const learnerEmail = agent?.email || user?.email || null;
  const learnerName =
    agent?.full_name ||
    (user?.user_metadata as any)?.full_name ||
    (user?.user_metadata as any)?.name ||
    user?.email?.split("@")[0] ||
    null;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-surface-1/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Left: Brand & Back */}
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/agents"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground px-2.5 py-1.5 rounded-lg hover:bg-surface-2 transition-colors shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Agent Hub</span>
            </Link>

            <div className="h-5 w-px bg-border/80 hidden sm:block" />

            <Link to="/playbooks" className="flex items-center gap-2.5 min-w-0 group">
              <img
                src={logo}
                alt="MSREG"
                className="h-7 w-auto object-contain shrink-0"
              />
              <div className="min-w-0">
                <p className="text-sm font-extrabold tracking-tight text-foreground group-hover:text-gold transition-colors truncate flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-gold shrink-0 hidden xs:inline" />
                  <span>Courses &amp; Playbooks</span>
                </p>
                <p className="text-[10px] text-muted-foreground hidden md:block">
                  MSREG Training Academy &amp; AI Knowledge Library
                </p>
              </div>
            </Link>
          </div>

          {/* Right: Learner Identity + Admin Link */}
          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && (
              <Link to="/admin/playbooks">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-3 text-xs border-gold/40 bg-gold/10 text-gold hover:bg-gold/20 cursor-pointer gap-1.5"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Manage Courses</span>
                </Button>
              </Link>
            )}

            {learnerEmail ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-2 border border-border text-xs">
                <UserCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="font-semibold text-foreground max-w-[140px] truncate">
                  {learnerName}
                </span>
              </div>
            ) : (
              <Button
                size="sm"
                onClick={() => signInWithGoogle(window.location.href)}
                className="h-8 px-3 bg-gold hover:bg-gold/90 text-navy font-bold text-xs cursor-pointer gap-1.5"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In to Track Progress</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
