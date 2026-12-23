import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAgentAuth, isValidAgentEmail } from "@/hooks/use-agent-auth";
import { FocusedScreen } from "@/components/agent-page";
import { BrandLogo } from "@/components/brand-logo";
import { GoogleButton, OrEmail } from "@/components/google-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@tanstack/react-router";

interface AgentAuthViewProps {
  title?: string;
  subtitle?: string;
  onSuccessRedirectTo?: string;
}

export function AgentAuthView({
  title = "Seller Net Proceeds",
  subtitle = "Sign in with your team email to create net sheets and find the ones you've saved.",
  onSuccessRedirectTo = "/seller-net-proceeds",
}: AgentAuthViewProps) {
  const { signInAgent, signInWithGoogle } = useAgentAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  // Sign in state
  const [signInEmail, setSignInEmail] = useState("");
  const [signInPassword, setSignInPassword] = useState("");

  const handleGoogleSignIn = async () => {
    setGoogleBusy(true);
    try {
      await signInWithGoogle(window.location.href);
    } catch (err: any) {
      toast.error(err.message || "Failed to sign in with Google");
      setGoogleBusy(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidAgentEmail(signInEmail)) {
      toast.error("Please enter a valid @mattsmithrealestategroup.com email");
      return;
    }
    setBusy(true);
    try {
      await signInAgent(signInEmail, signInPassword);
      toast.success("You're signed in");
      navigate({ to: onSuccessRedirectTo, replace: true });
    } catch (err: any) {
      toast.error(err.message || "Failed to sign in");
    } finally {
      setBusy(false);
    }
  };

  return (
    <FocusedScreen
      footer={
        <Link to="/agents" className="underline-offset-4 hover:text-foreground hover:underline">
          Back to Agent Hub
        </Link>
      }
    >
      <BrandLogo className="w-36" />
      <h1 className="mt-8 text-2xl font-semibold leading-tight">{title}</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{subtitle}</p>

      <div className="mt-6">
        <GoogleButton onClick={handleGoogleSignIn} busy={googleBusy} disabled={busy} />
        <p className="mt-3 text-sm text-text-secondary">
          First time here, or forgot your password? Use Google. It opens the same account.
        </p>
        <OrEmail />
        <form onSubmit={handleSignIn} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="signin-email">Team email</Label>
            <Input
              id="signin-email"
              type="email"
              value={signInEmail}
              onChange={(e) => setSignInEmail(e.target.value)}
              className="h-11"
              placeholder="name@mattsmithrealestategroup.com"
              autoComplete="email"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="signin-pass">Password</Label>
            <Input
              id="signin-pass"
              type="password"
              autoComplete="current-password"
              value={signInPassword}
              onChange={(e) => setSignInPassword(e.target.value)}
              className="h-11"
              required
            />
          </div>
          <Button type="submit" size="lg" disabled={busy} className="w-full">
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </div>
    </FocusedScreen>
  );
}
