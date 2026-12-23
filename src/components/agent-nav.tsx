import { useNavigate } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { AgentHeader } from "@/components/agent-page";
import { Button } from "@/components/ui/button";
import { useAgentAuth } from "@/hooks/use-agent-auth";

/** Header for agent tools that need a personal sign-in. */
export function AgentNav({ title = "Net proceeds" }: { title?: string }) {
  const { agent, signOutAgent } = useAgentAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOutAgent();
    navigate({ to: "/agents", replace: true });
  };

  return (
    <AgentHeader
      title={title}
      width="max-w-7xl"
      actions={
        <>
          {agent && (
            <span className="mr-1 hidden max-w-48 truncate text-sm text-muted-foreground sm:block">
              {agent.full_name}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={handleSignOut}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut />
          </Button>
        </>
      }
    />
  );
}
