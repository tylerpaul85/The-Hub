import { createFileRoute, Outlet, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { AccessGate, LegalLinks } from "@/components/agent-page";
import { verifyToolboxCode } from "@/lib/toolbox-public.functions";

export const Route = createFileRoute("/agents")({
  ssr: false,
  component: AgentsLayout,
  head: () => ({
    meta: [
      { title: "Agent Hub — MSREG" },
      { name: "description", content: "Matt Smith Real Estate Group Agent Hub." },
      { name: "robots", content: "noindex, nofollow, noarchive, nosnippet" },
      { name: "googlebot", content: "noindex, nofollow" },
      { name: "apple-mobile-web-app-title", content: "MSREG Agent Hub" },
      { name: "application-name", content: "MSREG Agent Hub" },
    ],
  }),
});

const UNLOCK_KEY = "msreg-agent-hub-unlocked";
const TOOLBOX_TOKEN_KEY = "msreg-toolbox-token";

function AgentsLayout() {
  const [unlocked, setUnlocked] = useState<boolean | null>(null);

  // Swap PWA manifest + apple title for the duration of any /agents page
  useEffect(() => {
    const linkEl = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null;
    const prevHref = linkEl?.getAttribute("href");
    if (linkEl) linkEl.setAttribute("href", "/agents-manifest.webmanifest");

    const appleTitle = document.querySelector(
      'meta[name="apple-mobile-web-app-title"]',
    ) as HTMLMetaElement | null;
    const prevAppleTitle = appleTitle?.getAttribute("content");
    if (appleTitle) appleTitle.setAttribute("content", "MSREG Agent Hub");

    const appName = document.querySelector(
      'meta[name="application-name"]',
    ) as HTMLMetaElement | null;
    const prevAppName = appName?.getAttribute("content");
    if (appName) appName.setAttribute("content", "MSREG Agent Hub");

    return () => {
      if (linkEl && prevHref) linkEl.setAttribute("href", prevHref);
      if (appleTitle && prevAppleTitle) appleTitle.setAttribute("content", prevAppleTitle);
      if (appName && prevAppName) appName.setAttribute("content", prevAppName);
    };
  }, []);

  useEffect(() => {
    try {
      setUnlocked(localStorage.getItem(UNLOCK_KEY) === "1");
    } catch {
      setUnlocked(false);
    }
  }, []);

  if (unlocked === null) {
    return <div className="min-h-screen bg-background" />;
  }

  if (!unlocked) {
    return (
      <Gate
        onUnlock={(token) => {
          try {
            localStorage.setItem(UNLOCK_KEY, "1");
            // Also unlock the toolbox so the agent doesn't re-enter the code there
            localStorage.setItem(TOOLBOX_TOKEN_KEY, token);
          } catch {}
          setUnlocked(true);
        }}
      />
    );
  }

  return <Outlet />;
}

function Gate({ onUnlock }: { onUnlock: (token: string) => void }) {
  const verify = useServerFn(verifyToolboxCode);

  return (
    <AccessGate
      title="Agent Hub"
      description="Net sheets, open houses, closing gifts and everything else you need for your clients."
      submitLabel="Open Agent Hub"
      onSubmit={async (code) => {
        const { token } = await verify({ data: { code } });
        onUnlock(token);
      }}
      footer={
        <div className="space-y-4">
          <p>
            Work in the office?{" "}
            <Link to="/auth" className="text-accent underline-offset-4 hover:underline">
              Staff sign in
            </Link>
          </p>
          <LegalLinks />
        </div>
      }
    />
  );
}
