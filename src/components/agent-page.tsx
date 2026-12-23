import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight, ChevronDown, Lock } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_HUB_CARDS, hubCardLink, rememberHubCard } from "@/lib/hub-cards.config";
import { cn } from "@/lib/utils";

/**
 * The header every agent tool shares: a way home, the name of the tool (which
 * is also a menu to the other tools), and that tool's own actions.
 */
export function AgentHeader({
  title,
  actions,
  width = "max-w-6xl",
}: {
  title: string;
  actions?: ReactNode;
  width?: string;
}) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface-1 pt-[env(safe-area-inset-top)] print:hidden">
      <div className={cn("mx-auto flex h-14 w-full items-center gap-1 px-1.5 sm:px-5", width)}>
        <Button asChild variant="ghost" size="icon" className="shrink-0">
          <Link to="/agents" aria-label="Back to Agent Hub" title="Back to Agent Hub">
            <ArrowLeft />
          </Link>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="min-w-0 shrink gap-1 px-1 text-sm font-semibold sm:gap-2 sm:px-2 sm:text-base">
              <span className="truncate">{title}</span>
              <ChevronDown className="text-muted-foreground" aria-hidden />
              <span className="sr-only">Switch tool</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            {DEFAULT_HUB_CARDS.map((card) => {
              const link = hubCardLink(card);
              const body = (
                <>
                  <card.icon className="text-muted-foreground" aria-hidden />
                  <span className="flex-1">{card.title}</span>
                  {link.href && <ArrowUpRight className="text-muted-foreground" aria-hidden />}
                </>
              );
              return (
                <DropdownMenuItem key={card.id} asChild className="min-h-9 cursor-pointer">
                  {link.href ? (
                    <a href={link.href} target="_blank" rel="noopener noreferrer">
                      {body}
                    </a>
                  ) : (
                    <Link
                      to={link.to as any}
                      search={link.search as any}
                      onClick={() => rememberHubCard(card.id)}
                    >
                      {body}
                    </Link>
                  )}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {actions}
          {/* Tool buttons come first on phones; the hub home still has this. */}
          <span className={cn(!!actions && "hidden sm:inline-flex")}>
            <ThemeToggle />
          </span>
        </div>
      </div>
    </header>
  );
}

/** Forgets the team access code on a shared computer. */
export function LockButton({ onLock }: { onLock: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onLock}
      aria-label="Lock on this device"
      title="Lock on this device"
    >
      <Lock />
    </Button>
  );
}

/** Page title block used under AgentHeader on form pages. */
export function AgentIntro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold leading-tight">{title}</h1>
      {children && (
        <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-text-secondary">
          {children}
        </p>
      )}
    </div>
  );
}

/** Centred single-task screen: sign in, access code, confirmation. */
export function FocusedScreen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] text-foreground">
      <div className="w-full max-w-sm">{children}</div>
      {footer && <div className="mt-10 text-center text-sm text-muted-foreground">{footer}</div>}
    </div>
  );
}

/**
 * Team access code screen. `onSubmit` should throw when the code is wrong; the
 * reason is shown next to the field, where people are already looking.
 */
export function AccessGate({
  title,
  description,
  submitLabel,
  onSubmit,
  footer,
}: {
  title: string;
  description: string;
  submitLabel: string;
  onSubmit: (code: string) => Promise<void>;
  footer?: ReactNode;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError("Enter the team access code.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(code.trim());
    } catch (err: any) {
      setError(
        /incorrect|invalid|wrong/i.test(err?.message ?? "")
          ? "That code isn't right. Check it and try again."
          : "We couldn't check the code. Make sure you're online, then try again.",
      );
      setBusy(false);
      // Typing again replaces the wrong code instead of adding to it
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  };

  return (
    <FocusedScreen footer={footer}>
      <BrandLogo className="w-36" />
      <h1 className="mt-8 text-2xl font-semibold leading-tight">{title}</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{description}</p>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor={id}>Team access code</Label>
          <Input
            id={id}
            ref={inputRef}
            autoFocus
            type="password"
            autoComplete="off"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (error) setError(null);
            }}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
            className="h-11"
          />
          {error && (
            <p id={`${id}-error`} role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" disabled={busy} className="w-full">
          {busy ? "Checking code…" : submitLabel}
        </Button>
      </form>
      <p className="mt-4 text-sm text-muted-foreground">
        You only need to do this once on each device.
      </p>
    </FocusedScreen>
  );
}

/** Policy links that must stay reachable without signing in. */
export function LegalLinks({ className }: { className?: string }) {
  const link = "underline-offset-4 transition-colors hover:text-foreground hover:underline";
  return (
    <nav
      aria-label="Policies"
      className={cn("flex flex-wrap items-center justify-center gap-x-5 gap-y-2", className)}
    >
      <Link to="/privacy-policy" className={link}>
        Privacy policy
      </Link>
      <Link to="/sms-terms" className={link}>
        SMS terms
      </Link>
      <Link to="/data-deletion" className={link}>
        Data deletion
      </Link>
    </nav>
  );
}
