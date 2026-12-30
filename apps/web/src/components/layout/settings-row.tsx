import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function SettingsRow({
  label,
  htmlFor,
  description,
  className,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  description?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-x-4 gap-y-1 sm:flex-nowrap",
        className,
      )}
    >
      <div
        className={cn(
          "flex min-h-(--control-h) min-w-0 flex-col gap-0.5",
          description ? "flex-1 basis-52 pt-1.5 sm:flex-initial" : "justify-center",
        )}
      >
        <Label htmlFor={htmlFor}>{label}</Label>
        {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
      </div>
      <div className="flex min-h-(--control-h) shrink-0 items-center gap-1.5">{children}</div>
    </div>
  );
}
