import type { ReactNode } from "react";

export function BulletList({ children }: { children: ReactNode }) {
  return <ul className="space-y-1">{children}</ul>;
}

export function BulletItem({ bullet = true, children }: { bullet?: boolean; children: ReactNode }) {
  return (
    <li className="flex gap-2">
      {bullet && (
        <span aria-hidden className="text-muted-foreground/60 select-none">
          &bull;
        </span>
      )}
      {children}
    </li>
  );
}
