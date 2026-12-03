import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const TONE_CLASS = {
  default: undefined,
  success: "border-success",
  active: "border-primary/50",
} as const;

export function ReviewBlock({
  header,
  tone = "default",
  className,
  children,
}: {
  header?: ReactNode;
  tone?: keyof typeof TONE_CLASS;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("overflow-hidden rounded-md border", TONE_CLASS[tone], className)}>
      {header !== undefined && (
        <div className="bg-muted flex flex-wrap items-center gap-2 px-3 py-1.5 text-sm">
          {header}
        </div>
      )}
      {children}
    </div>
  );
}
