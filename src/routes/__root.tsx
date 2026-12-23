import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AuthProvider } from "@/hooks/use-auth";
import { AgentAuthProvider } from "@/hooks/use-agent-auth";
import { ThemeProvider } from "@/components/theme-provider";
import { supabase } from "@/integrations/supabase/client";
import { Toaster } from "@/components/ui/sonner";
import { ConfirmHost } from "@/components/confirm-action";
import favicon from "@/assets/msreg-logo.png";
import { registerServiceWorker } from "@/lib/register-sw";
import { IosInstallPrompt } from "@/components/ios-install-prompt";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">We can't find that page</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The link may be old, or the page may have moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error("Root error boundary caught error:", error);
  const router = useRouter();

  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });

    // Auto-recover from chunk loading errors caused by fresh deployments replacing old bundle hashes
    const errMsg = error?.message || "";
    const isChunkOrDeployError =
      errMsg.includes("Failed to fetch dynamically imported module") ||
      errMsg.includes("Importing a module script failed") ||
      errMsg.includes("error loading dynamically imported module") ||
      error?.name === "ChunkLoadError";

    if (isChunkOrDeployError && typeof window !== "undefined") {
      const reloadKey = `chunk_reload_lock`;
      const lastReload = sessionStorage.getItem(reloadKey);
      const now = Date.now();
      // Only auto-reload once every 10 seconds to prevent infinite reload loops
      if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
        sessionStorage.setItem(reloadKey, String(now));
        window.location.reload();
      }
    }
  }, [error]);

  const handleHardReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    } else {
      router.invalidate();
      reset();
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground break-words">
          Reload to try again. If it keeps happening, send the details below to whoever looks after
          the Hub.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={handleHardReload}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
          >
            Reload page
          </button>
          <a
            href="/"
            className="rounded-md border border-border bg-surface-1 px-4 py-2 text-sm font-medium hover:bg-surface-2"
          >
            Go home
          </a>
        </div>
        {error?.stack && (
          <details className="mt-4 text-left text-xs text-muted-foreground max-h-36 overflow-auto rounded border border-border bg-surface-2 p-2">
            <summary className="cursor-pointer hover:text-foreground">Details for support</summary>
            <pre className="mt-2 whitespace-pre-wrap font-mono text-xs">{`${error.message}\n\n${error.stack}`}</pre>
          </details>
        )}
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#121315" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "The Hub" },
      { name: "application-name", content: "MSREG Hub" },
      { title: "MSREG Hub" },
      {
        name: "description",
        content: "Internal operations hub for Matt Smith Real Estate Group.",
      },
      { property: "og:title", content: "MSREG Hub" },
      { name: "twitter:title", content: "MSREG Hub" },
      {
        property: "og:description",
        content: "Internal operations hub for Matt Smith Real Estate Group.",
      },
      {
        name: "twitter:description",
        content: "Internal operations hub for Matt Smith Real Estate Group.",
      },
      {
        property: "og:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/150d609f-7cbf-4335-a1b7-1fb40a097cb1/id-preview-3f8981c5--99af75db-2b9c-4961-9fe4-dcfbcccedaea.lovable.app-1781122672821.png",
      },
      {
        name: "twitter:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/150d609f-7cbf-4335-a1b7-1fb40a097cb1/id-preview-3f8981c5--99af75db-2b9c-4961-9fe4-dcfbcccedaea.lovable.app-1781122672821.png",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: favicon },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("msreg-theme-preference")||"system";var d=t==="dark"||(t==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.remove("dark","light");r.classList.add(d?"dark":"light");r.style.colorScheme=d?"dark":"light";}catch(e){}})()`,
          }}
        />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => subscription.unsubscribe();
  }, [queryClient, router]);

  useEffect(() => {
    registerServiceWorker();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <AgentAuthProvider>
            <Outlet />
            <Toaster />
            <ConfirmHost />
            <IosInstallPrompt />
          </AgentAuthProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
