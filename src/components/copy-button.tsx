import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Two icons in one slot. They cross-fade through a slight blur instead of snapping. */
export function IconSwap({
  active,
  from,
  to,
  className,
}: {
  active: boolean;
  from: ReactNode;
  to: ReactNode;
  className?: string;
}) {
  const layer =
    "col-start-1 row-start-1 grid place-items-center transition-[opacity,filter,transform] duration-200 ease-out";
  return (
    <span className={cn("inline-grid place-items-center", className)} aria-hidden>
      <span className={cn(layer, active && "scale-75 opacity-0 blur-[2px]")}>{from}</span>
      <span className={cn(layer, !active && "scale-75 opacity-0 blur-[2px]")}>{to}</span>
    </span>
  );
}

export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  ...props
}: { text: string | (() => string); label?: string; copiedLabel?: string } & Omit<
  ButtonProps,
  "onClick" | "children"
>) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(typeof text === "function" ? text() : text);
      setCopied(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Your browser blocked copying. Select the text and copy it instead.");
    }
  };

  return (
    <Button type="button" variant="outline" size="sm" {...props} onClick={copy}>
      <IconSwap active={copied} from={<Copy />} to={<Check className="text-success" />} />
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </Button>
  );
}
