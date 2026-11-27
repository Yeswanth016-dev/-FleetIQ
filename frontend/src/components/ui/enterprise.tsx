"use client";

import React from "react";
import { AlertTriangle, RefreshCw, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function PageHeader({
  title,
  description,
  badge,
  actions,
}: {
  title: string;
  description?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-2xl font-bold tracking-tight text-foreground">{title}</h2>
          {badge}
        </div>
        {description && <p className="text-sm text-muted-foreground max-w-3xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

type AccentTone = "blue" | "teal" | "violet" | "amber" | "red" | "slate";

const TONE_MAP: Record<AccentTone, { iconBg: string; iconText: string; ring: string }> = {
  blue: {
    iconBg: "bg-blue-500/12 dark:bg-blue-500/15",
    iconText: "text-blue-600 dark:text-blue-400",
    ring: "border-blue-500/20",
  },
  teal: {
    iconBg: "bg-teal-500/12 dark:bg-teal-500/15",
    iconText: "text-teal-600 dark:text-teal-400",
    ring: "border-teal-500/20",
  },
  violet: {
    iconBg: "bg-violet-500/12 dark:bg-violet-500/15",
    iconText: "text-violet-600 dark:text-violet-400",
    ring: "border-violet-500/20",
  },
  amber: {
    iconBg: "bg-amber-500/12 dark:bg-amber-500/15",
    iconText: "text-amber-600 dark:text-amber-400",
    ring: "border-amber-500/20",
  },
  red: {
    iconBg: "bg-red-500/12 dark:bg-red-500/15",
    iconText: "text-red-600 dark:text-red-400",
    ring: "border-red-500/20",
  },
  slate: {
    iconBg: "bg-slate-500/12 dark:bg-slate-500/15",
    iconText: "text-slate-600 dark:text-slate-300",
    ring: "border-border",
  },
};

export function KpiCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = "blue",
  badge,
  className,
}: {
  label: string;
  value: React.ReactNode;
  subtext?: React.ReactNode;
  icon: LucideIcon;
  tone?: AccentTone;
  badge?: React.ReactNode;
  className?: string;
}) {
  const styles = TONE_MAP[tone];
  return (
    <Card className={cn("hover:border-primary/40 transition-all duration-200", className)}>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
            <div className="text-2xl font-bold tracking-tight tabular-nums text-foreground">{value}</div>
          </div>
          <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border", styles.iconBg, styles.ring)}>
            <Icon className={cn("h-4 w-4", styles.iconText)} />
          </div>
        </div>
        {(subtext || badge) && (
          <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate">{subtext}</span>
            {badge}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-6 py-10 text-center",
        className
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground mb-3">
        <Icon className="h-5 w-5" />
      </div>
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      <p className="mt-1 max-w-md text-xs text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({
  title = "Unable to load data",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-300/60 bg-amber-50/90 p-4 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">{title}</p>
          <p className="text-xs opacity-85 mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry} className="shrink-0">
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-11 w-full rounded-lg bg-muted/60" />
      ))}
    </div>
  );
}
