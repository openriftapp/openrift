import type { ReactNode } from "react";
import { useState } from "react";

import { PAGE_TOP_BAR_GEOMETRY } from "@/components/layout/page-top-bar";
import { useIsStuck } from "@/hooks/use-is-stuck";
import { useMeasuredHeight } from "@/hooks/use-measured-height";
import { STICKY_SURFACE } from "@/lib/sticky-surface";
import { cn } from "@/lib/utils";

export function useStickyToolbar() {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  return { setElement, stuck: useIsStuck(element), height: useMeasuredHeight(element) };
}

export function StickyToolbar({
  toolbar: { setElement, stuck },
  className,
  children,
}: {
  toolbar: ReturnType<typeof useStickyToolbar>;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      ref={setElement}
      className={cn(
        PAGE_TOP_BAR_GEOMETRY,
        stuck && STICKY_SURFACE,
        "px-safe mx-safe-neg z-20 flex items-center gap-2",
        className,
      )}
    >
      {children}
    </div>
  );
}
