import type { ReactNode } from "react";

export function ImagePlaceholder({ children }: { children: ReactNode }) {
  return (
    <div className="text-muted-foreground border-input flex h-48 items-center justify-center rounded-md border border-dashed px-3 text-center">
      {children}
    </div>
  );
}
