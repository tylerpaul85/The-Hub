import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { Settings2 } from "lucide-react";
import { AgentHeader } from "@/components/agent-page";
import { useAgentAuth } from "@/hooks/use-agent-auth";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/playbooks")({
  ssr: false,
  component: PlaybooksPortalLayout,
  head: () => ({
    meta: [
      { title: "Courses — MSREG Hub" },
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
      <AgentHeader
        title="Courses"
        width="max-w-7xl"
        actions={
          <>
            {isAdmin && (
              <Button asChild variant="ghost">
                <Link to="/admin/playbooks" aria-label="Manage courses">
                  <Settings2 aria-hidden />
                  <span className="hidden sm:inline">Manage</span>
                </Link>
              </Button>
            )}
            {learnerEmail ? (
              <span className="mx-1 hidden max-w-40 truncate text-sm text-muted-foreground sm:block">
                {learnerName}
              </span>
            ) : (
              <Button onClick={() => signInWithGoogle(window.location.href)}>
                Sign in<span className="hidden sm:inline"> to save progress</span>
              </Button>
            )}
          </>
        }
      />

      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
