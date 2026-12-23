import { useId, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { AgentHeader, AgentIntro } from "@/components/agent-page";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Frame for the request forms agents fill in. */
export function AgentFormPage({
  title,
  heading,
  intro,
  children,
}: {
  title: string;
  heading: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <AgentHeader title={title} width="max-w-3xl" />
      <main className="mx-auto max-w-3xl px-4 pb-[max(4rem,env(safe-area-inset-bottom))] pt-8 sm:px-6">
        <AgentIntro title={heading}>{intro}</AgentIntro>
        <div className="mt-8">{children}</div>
      </main>
    </div>
  );
}

/** A named group of fields. Space separates groups, so they need no boxes or rules. */
export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h2 className="text-lg font-semibold leading-snug">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-text-secondary">{description}</p>}
      <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

export function Field({
  id,
  label,
  optional,
  hint,
  error,
  wide,
  children,
}: {
  id?: string;
  label: string;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | false;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", wide && "sm:col-span-2")}>
      <Label htmlFor={id}>
        {label}
        {optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
      </Label>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : (
        hint && <p className="text-sm text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

/** Radio or checkbox options drawn as roomy targets, built on real inputs. */
export function Choices<T extends string>({
  legend,
  type,
  options,
  selected,
  onToggle,
  error,
  columns = "sm:grid-cols-3",
}: {
  legend: string;
  type: "radio" | "checkbox";
  options: ReadonlyArray<{ value: T; label: string; description?: string }>;
  selected: ReadonlyArray<string>;
  onToggle: (value: T) => void;
  error?: string | false;
  columns?: string;
}) {
  const name = useId();
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-1.5 text-sm font-medium leading-none">{legend}</legend>
      <div className={cn("grid grid-cols-2 gap-2", columns)}>
        {options.map((option) => {
          const checked = selected.includes(option.value);
          return (
            <label
              key={option.value}
              className={cn(
                "flex min-h-11 cursor-pointer select-none items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm transition-[background-color,border-color,scale] active:scale-[0.97] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
                checked
                  ? "border-accent bg-accent-subtle"
                  : "border-border bg-surface-1 hover:border-text-muted",
              )}
            >
              <input
                type={type}
                name={name}
                checked={checked}
                onChange={() => onToggle(option.value)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 grid h-4 w-4 shrink-0 place-items-center border transition-colors",
                  type === "radio" ? "rounded-full" : "rounded-sm",
                  checked
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-text-muted bg-surface-1",
                )}
              >
                {type === "radio" ? (
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full bg-current transition-transform ease-out",
                      !checked && "scale-0",
                    )}
                  />
                ) : (
                  <Check
                    className={cn("h-3 w-3 transition-transform ease-out", !checked && "scale-0")}
                    strokeWidth={3}
                  />
                )}
              </span>
              <span className="min-w-0">
                <span className="block font-medium leading-snug">{option.label}</span>
                {option.description && (
                  <span className="mt-0.5 block text-muted-foreground">{option.description}</span>
                )}
              </span>
            </label>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** What people see after sending a form: that it worked, and what happens next. */
export function FormSent({
  title,
  children,
  againLabel,
  onAgain,
  extra,
}: {
  title: string;
  children: ReactNode;
  againLabel: string;
  onAgain: () => void;
  extra?: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background px-4 text-foreground">
      <main className="mx-auto max-w-lg pb-16 pt-[max(5rem,12vh)]" role="status">
        <span className="confirm-pulse grid h-12 w-12 place-items-center rounded-full bg-success text-on-status">
          <Check className="h-6 w-6" strokeWidth={2.5} aria-hidden />
        </span>
        <h1 className="mt-6 text-2xl font-semibold leading-tight">{title}</h1>
        <div className="mt-2 text-base leading-relaxed text-text-secondary">{children}</div>
        {extra}
        <div className="mt-8 flex flex-wrap gap-2">
          <Button asChild size="lg">
            <Link to="/agents">Back to Agent Hub</Link>
          </Button>
          <Button size="lg" variant="outline" onClick={onAgain}>
            {againLabel}
          </Button>
        </div>
      </main>
    </div>
  );
}
