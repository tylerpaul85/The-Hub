import { createFileRoute, Outlet, useNavigate, useRouterState, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { AppShell } from "@/components/app-shell";
import { ContentDetailProvider } from "@/components/content-detail-provider";
import { FocusedScreen } from "@/components/agent-page";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { CLIENT_CARE_ALLOWED_PREFIXES } from "@/lib/navigation";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  component: AuthLayout,
});

function AuthLayout() {
  const { user, loading, roles, isPendingApproval, signOut } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isClientCareOnly = roles.length > 0 && roles.every((r) => r === "client_care");

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash) {
      const hash = window.location.hash;
      if (hash.includes("type=recovery") || hash.includes("access_token=")) {
        navigate({ to: "/reset-password", hash: hash.substring(1), replace: true });
        return;
      }
    }

    if (!loading && !user) navigate({ to: "/auth", replace: true });
  }, [user, loading, navigate]);

  useEffect(() => {
    if (loading || !user) return;
    if (!isClientCareOnly) return;
    const allowed = CLIENT_CARE_ALLOWED_PREFIXES.some(
      (p) => pathname === p || pathname.startsWith(p + "/"),
    );
    if (!allowed) navigate({ to: "/dashboard", replace: true });
  }, [pathname, isClientCareOnly, loading, user, navigate]);

  if (loading || !user) {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-background"
        role="status"
        aria-label="Loading"
      >
        <BrandLogo variant="mark" className="w-28 text-muted-foreground" />
      </div>
    );
  }

  // Signed in, but an admin hasn't given this account a role yet
  if (isPendingApproval) {
    return (
      <FocusedScreen
        footer={
          <>
            Signed in as {user.email}.{" "}
            <button onClick={signOut} className="cursor-pointer text-accent hover:underline">
              Sign out
            </button>
          </>
        }
      >
        <BrandLogo className="w-36" />
        <h1 className="mt-8 text-2xl font-semibold leading-tight">
          Your staff account is waiting for approval
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
          An admin needs to give you a role before you can open the staff side of the Hub.
        </p>
        <div className="mt-6 rounded-lg bg-surface-2 p-4">
          <h2 className="text-sm font-semibold">Are you an agent?</h2>
          <p className="mt-1 text-sm leading-relaxed text-text-secondary">
            You don't need approval. Net sheets, open houses and requests are all in the Agent Hub.
          </p>
          <Button asChild className="mt-3 w-full">
            <Link to="/agents">Go to Agent Hub</Link>
          </Button>
        </div>
      </FocusedScreen>
    );
  }

  return (
    <ContentDetailProvider>
      <AppShell>
        <Outlet />
      </AppShell>
    </ContentDetailProvider>
  );
}
