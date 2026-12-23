import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import { FocusedScreen, LegalLinks } from "@/components/agent-page";
import { BrandLogo } from "@/components/brand-logo";
import { GoogleButton, OrEmail } from "@/components/google-button";
import { logAuthEvent, checkRateLimit } from "@/lib/audit.functions";

export const Route = createFileRoute("/auth")({
  component: AuthPage,
  head: () => ({ meta: [{ title: "Sign in — MSREG Hub" }] }),
});

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const logEvent = useServerFn(logAuthEvent);
  const checkLimit = useServerFn(checkRateLimit);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("reason") === "timeout") {
        toast.info("Your session expired due to inactivity. Please sign in again.");
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash) {
      const hash = window.location.hash;
      if (hash.includes("type=recovery") || hash.includes("access_token=")) {
        navigate({ to: "/reset-password", hash: hash.substring(1), replace: true });
        return;
      }
    }

    if (!loading && user) navigate({ to: "/dashboard", replace: true });
  }, [user, loading, navigate]);

  const handleGoogleSignIn = async () => {
    setGoogleBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            // Suggest Google to restrict picker to MSREG workspace accounts.
            // NOTE: this is a UX hint only — domain is hard-blocked server-side.
            hd: "mattsmithrealestategroup.com",
            access_type: "offline",
            prompt: "select_account",
          },
        },
      });
      if (error) throw error;
      // Browser will redirect to Google — no further action needed here.
    } catch (err: any) {
      toast.error(err.message ?? "Google sign-in failed");
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        if (!firstName.trim() || !lastName.trim())
          throw new Error("First and last name are required");
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/dashboard`,
            data: { first_name: firstName.trim(), last_name: lastName.trim() },
          },
        });
        if (error) throw error;
        logEvent({ data: { event_type: "auth.signup", email } }).catch(() => {});
        toast.success("Account created. You can sign in.");
        setMode("signin");
      } else {
        // Rate-limit check: 10 attempts / 10 min per IP (and per email).
        const limit = await checkLimit({
          data: { bucket: "login", key: email.toLowerCase(), window_seconds: 600, max: 10 },
        }).catch(() => ({ allowed: true }));
        if (!limit.allowed) {
          logEvent({ data: { event_type: "auth.rate_limited", email } }).catch(() => {});
          throw new Error("Too many sign-in attempts. Please wait 10 minutes and try again.");
        }
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          logEvent({
            data: { event_type: "auth.login_failure", email, reason: error.message },
          }).catch(() => {});
          throw error;
        }
        logEvent({ data: { event_type: "auth.login_success", email } }).catch(() => {});
        navigate({ to: "/dashboard", replace: true });
      }
    } catch (err: any) {
      toast.error(err.message ?? "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      toast.error("Please enter your email.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: "https://www.msreginternal.com/reset-password",
      });
      if (error) throw error;
      toast.success("Password reset email sent. Check your inbox.");
    } catch (err: any) {
      toast.error(err.message ?? "Failed to send password reset email");
    } finally {
      setBusy(false);
    }
  };

  const heading =
    mode === "signup"
      ? "Create a staff account"
      : mode === "forgot"
        ? "Reset your password"
        : "Staff sign in";
  const lead =
    mode === "signup"
      ? "An admin approves new accounts before they can open the staff side."
      : mode === "forgot"
        ? "We'll email you a link to choose a new one."
        : "For the office team. Agents don't need an account here.";

  return (
    <FocusedScreen
      footer={
        <div className="space-y-4">
          <p>
            Are you an agent?{" "}
            <Link to="/agents" className="text-accent underline-offset-4 hover:underline">
              Go to Agent Hub
            </Link>
          </p>
          <LegalLinks />
        </div>
      }
    >
      <BrandLogo className="w-36" />
      <h1 className="mt-8 text-2xl font-semibold leading-tight">{heading}</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{lead}</p>

      {mode === "forgot" ? (
        <form onSubmit={handleForgotPasswordSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">Email</Label>
            <Input
              id="forgot-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11"
              autoComplete="email"
              placeholder="name@mattsmithrealestategroup.com"
            />
          </div>
          <Button type="submit" size="lg" disabled={busy} className="w-full">
            {busy ? "Sending link…" : "Email me a link"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => setMode("signin")}
          >
            Back to sign in
          </Button>
        </form>
      ) : (
        <div className="mt-6">
          <GoogleButton onClick={handleGoogleSignIn} busy={googleBusy} disabled={busy} />
          <OrEmail />

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="first-name">First name</Label>
                  <Input
                    id="first-name"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="h-11"
                    autoComplete="given-name"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="last-name">Last name</Label>
                  <Input
                    id="last-name"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="h-11"
                    autoComplete="family-name"
                  />
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11"
                autoComplete="email"
                placeholder="name@mattsmithrealestategroup.com"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <Label htmlFor="password">Password</Label>
                {mode === "signin" && (
                  <button
                    type="button"
                    onClick={() => setMode("forgot")}
                    className="cursor-pointer text-sm text-accent underline-offset-4 hover:underline"
                  >
                    Forgot it?
                  </button>
                )}
              </div>
              <Input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
              />
            </div>
            <Button type="submit" size="lg" disabled={busy} className="w-full">
              {mode === "signin"
                ? busy
                  ? "Signing in…"
                  : "Sign in"
                : busy
                  ? "Creating account…"
                  : "Create account"}
            </Button>
          </form>

          <p className="mt-5 text-sm text-text-secondary">
            {mode === "signin" ? "New to the office team? " : "Already have an account? "}
            <button
              type="button"
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
              className="cursor-pointer text-accent underline-offset-4 hover:underline"
            >
              {mode === "signin" ? "Create an account" : "Sign in"}
            </button>
          </p>
        </div>
      )}
    </FocusedScreen>
  );
}
