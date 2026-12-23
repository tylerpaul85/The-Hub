import type { ReactNode } from "react";

interface PageHeaderProps {
  /** Accepted for older call sites. The sidebar already says where you are. */
  category?: string;
  categoryTo?: string;
  title: string;
  description?: string;
  subtitle?: string;
  actions?: ReactNode;
  children?: ReactNode;
  badge?: ReactNode;
}

export function PageHeader({
  title,
  description,
  subtitle,
  actions,
  children,
  badge,
}: PageHeaderProps) {
  const detail = description ?? subtitle;
  const controls = actions ?? children;

  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold leading-tight">{title}</h1>
          {badge}
        </div>
        {detail && (
          <p className="mt-1 max-w-[68ch] text-sm leading-relaxed text-text-secondary">{detail}</p>
        )}
      </div>
      {controls && <div className="flex shrink-0 flex-wrap items-center gap-2">{controls}</div>}
    </header>
  );
}
