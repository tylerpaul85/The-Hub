import type { ElementType, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

interface EmptyStateProps {
  icon?: ElementType;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionTo?: string;
  action?: {
    label: string;
    onClick?: () => void;
    to?: string;
  };
  children?: ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  actionTo,
  action,
  children,
}: EmptyStateProps) {
  const label = action?.label ?? actionLabel;
  const onClick = action?.onClick ?? onAction;
  const to = action?.to ?? actionTo;

  return (
    <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
      {Icon && <Icon className="mb-3 h-6 w-6 text-muted-foreground" aria-hidden />}
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-text-secondary">{description}</p>
      {label && (
        <div className="mt-4">
          {to ? (
            <Button asChild size="sm">
              <Link to={to as any}>{label}</Link>
            </Button>
          ) : (
            <Button size="sm" onClick={onClick}>
              {label}
            </Button>
          )}
        </div>
      )}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
