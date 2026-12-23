import { useEffect, useState } from "react";
import { Share, X } from "lucide-react";

const STORAGE_KEY = "msreg-ios-install-dismissed-v1";

function isIos() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
  // iPadOS 13+ reports as Mac
  const iPadOS = navigator.platform === "MacIntel" && (navigator as any).maxTouchPoints > 1;
  return iOS || iPadOS;
}

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as any).standalone === true
  );
}

function isAgentSurface() {
  if (typeof window === "undefined") return false;
  const p = window.location.pathname;
  return (
    p.startsWith("/agents") ||
    p === "/request" ||
    p.startsWith("/request/") ||
    p === "/agent-toolbox" ||
    p.startsWith("/agent-toolbox/")
  );
}

export function IosInstallPrompt() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      if (isAgentSurface()) return; // Agent Hub has its own install tip + manifest
      if (localStorage.getItem(STORAGE_KEY)) return;
      if (!isIos() || isStandalone()) return;
      const t = setTimeout(() => setShow(true), 1500);
      return () => clearTimeout(t);
    } catch {
      /* ignore */
    }
  }, []);

  const dismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
    setShow(false);
  };

  if (!show) return null;

  return (
    <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-[100] flex items-center gap-2 rounded-lg border border-border bg-surface-1 py-1 pl-4 pr-1 text-sm shadow-overlay animate-in fade-in-0 slide-in-from-bottom-2 duration-200 ease-out">
      <p className="flex-1 py-2 leading-snug">
        Keep the hub on your phone: tap{" "}
        <Share className="mx-0.5 inline h-4 w-4 align-text-bottom" aria-label="Share" /> then{" "}
        <span className="font-medium">Add to Home Screen</span>
      </p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
