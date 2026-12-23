import { useRef } from "react";
import { useActiveIndicator } from "@/hooks/use-active-indicator";
import { cn } from "@/lib/utils";

/**
 * One-of-a-few filter. The highlight slides to the new choice, and the row
 * scrolls sideways on phones rather than wrapping.
 */
export function SegmentedControl<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string; count?: number }>;
  className?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  useActiveIndicator(listRef, indicatorRef, '[aria-pressed="true"]', "aria-pressed");

  return (
    <div
      ref={listRef}
      role="group"
      aria-label={label}
      className={cn(
        "relative inline-flex max-w-full shrink-0 items-center overflow-x-auto rounded-md bg-surface-2 p-1 scrollbar-none",
        className,
      )}
    >
      <span
        ref={indicatorRef}
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 rounded-sm bg-surface-1 opacity-0 ring-1 ring-border transition-[transform,width] duration-200 ease-in-out"
      />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "relative z-[1] flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-sm px-3 text-sm font-medium transition-colors pointer-coarse:h-9",
            value === option.value
              ? "text-foreground"
              : "text-text-secondary hover:text-foreground",
          )}
        >
          {option.label}
          {option.count !== undefined && (
            <span className="tabular-nums text-muted-foreground">{option.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
