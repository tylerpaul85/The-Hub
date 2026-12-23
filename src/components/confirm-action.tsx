import { useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";

interface Request {
  message: string;
  resolve: (confirmed: boolean) => void;
}

let show: ((request: Request) => void) | null = null;

/**
 * In-app replacement for window.confirm. Resolves true only when the person
 * presses the action button, so dismissing the dialog is always the safe path.
 *
 *   if (!(await confirmAction("Delete this task?"))) return;
 */
export function confirmAction(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (show) show({ message, resolve });
    else resolve(window.confirm(message));
  });
}

/** "Delete this task? Past work stays." becomes a title, a detail and a verb. */
function parse(message: string) {
  const match = message.trim().match(/^([\s\S]*?\?)\s*([\s\S]*)$/);
  const title = match ? match[1] : message.trim();
  const detail = match ? match[2].trim() : "";
  const lower = title.toLowerCase();
  const destructive =
    /\b(delete|remove|revoke|clear|stop|reset|cancel|restore|void|archive|overwrite|replace)\b/.test(lower);
  const verb = lower.match(
    /\b(delete|remove|revoke|clear|stop|reset|resend|send|restore|archive|publish|import|void|replace|run)\b/,
  )?.[1];
  const action = /\bcancel your rsvp\b/.test(lower)
    ? "Cancel RSVP"
    : verb
      ? verb[0].toUpperCase() + verb.slice(1)
      : "Continue";
  return { title, detail, destructive, action };
}

export function ConfirmHost() {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    show = (next) => {
      setRequest((current) => {
        current?.resolve(false);
        return next;
      });
      setOpen(true);
    };
    return () => {
      show = null;
    };
  }, []);

  const settle = (confirmed: boolean) => {
    request?.resolve(confirmed);
    setOpen(false);
  };

  const { title, detail, destructive, action } = parse(request?.message ?? "");

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && settle(false)}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription className={detail ? "whitespace-pre-line" : "sr-only"}>
            {detail || "Confirm to continue, or cancel to go back."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{action === "Cancel RSVP" ? "Keep RSVP" : "Cancel"}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => settle(true)}
            className={destructive ? buttonVariants({ variant: "destructive" }) : undefined}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
