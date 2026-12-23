import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { FocusedScreen } from "@/components/agent-page";
import { BrandLogo } from "@/components/brand-logo";

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
  head: () => ({ meta: [{ title: "Set your password — MSREG Hub" }] }),
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // 1. Handle the case where the recovery token is already in the URL hash on page load.
    if (typeof window !== "undefined" && window.location.hash) {
      const hash = window.location.hash;
      const params = new URLSearchParams(hash.substring(1));
      const type = params.get("type");
      const accessToken = params.get("access_token");
      const errorDesc = params.get("error_description");

      if (errorDesc) {
        toast.error(decodeURIComponent(errorDesc.replace(/\+/g, " ")));
      }

      if (type === "recovery" || accessToken) {
        setReady(true);
      }
    }

    // 2. Use supabase.auth.onAuthStateChange and check for the PASSWORD_RECOVERY event
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        setReady(true);
      } else if (session && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        // Fallback: If a session is established on initial load of hash redirect, also set to ready
        setReady(true);
      }
    });

    // 3. Fallback: check if we already have an active session
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setReady(true);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      return toast.error("Password must be at least 8 characters.");
    }
    if (password !== confirm) {
      return toast.error("Passwords don't match.");
    }

    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });

    if (error) {
      setSaving(false);
      return toast.error(error.message);
    }

    await supabase.auth.signOut();
    setSaving(false);

    toast.success("Password reset successful. Please sign in with your new password.");
    navigate({ to: "/auth" });
  };

  return (
    <FocusedScreen
      footer={
        <Link to="/auth" className="underline-offset-4 hover:text-foreground hover:underline">
          Back to sign in
        </Link>
      }
    >
      <BrandLogo className="w-36" />
      <h1 className="mt-8 text-2xl font-semibold leading-tight">Choose a new password</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-text-secondary" role="status">
        {ready
          ? "Use at least 8 characters."
          : "Checking your reset link. If this doesn't finish, request a new one from the sign-in page."}
      </p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="pw">New password</Label>
          <Input
            id="pw"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-11"
            required
            minLength={8}
            disabled={!ready}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pw2">Type it again</Label>
          <Input
            id="pw2"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="h-11"
            required
            minLength={8}
            disabled={!ready}
          />
        </div>
        <Button type="submit" size="lg" disabled={!ready || saving} className="w-full">
          {saving ? "Saving…" : "Save password"}
        </Button>
      </form>
    </FocusedScreen>
  );
}
