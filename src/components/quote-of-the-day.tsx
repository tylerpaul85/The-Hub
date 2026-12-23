import { useMemo } from "react";
import { getQuoteOfTheDay } from "@/lib/quotes";

export function QuoteOfTheDay() {
  const quote = useMemo(() => getQuoteOfTheDay(), []);
  return (
    <aside
      className="rounded-lg border border-border bg-card px-4 py-3"
      aria-label="Quote of the day"
    >
      <blockquote className="text-sm leading-relaxed text-foreground">
        &ldquo;{quote.text}&rdquo;
      </blockquote>
      <figcaption className="mt-1.5 text-xs text-muted-foreground">
        — {quote.author}
      </figcaption>
    </aside>
  );
}
