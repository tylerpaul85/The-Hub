import { cn } from "@/lib/utils";

/** Status label. Pass a tone through className, e.g. "bg-success-subtle text-success". */
export function StatusBadge({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm bg-surface-2 px-1.5 py-0.5 text-xs font-medium leading-4 text-text-secondary whitespace-nowrap",
        className,
      )}
    >
      {children}
    </span>
  );
}
