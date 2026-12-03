import type { ReactNode } from "react";

import type { TopBarCrumb } from "@/components/layout/top-bar-breadcrumb";
import { TopBarBreadcrumbBar } from "@/components/layout/top-bar-breadcrumb";
import type { MetaScopeBarProps } from "@/features/meta/components/meta-scope-bar";
import { MetaScopeBar } from "@/features/meta/components/meta-scope-bar";
import type { MetaScope } from "@/features/meta/lib/meta-scope";
import { CLEARED_SCOPE, nextScopeSearch } from "@/features/meta/lib/meta-scope";
import { cn, PAGE_WIDTH } from "@/lib/utils";

type SearchUpdate = (prev: Record<string, unknown>) => Record<string, unknown>;

export function MetaScopedPage({
  segments,
  title,
  writeSearch,
  scopeBar,
  hero,
  children,
}: {
  segments: TopBarCrumb[];
  title: string;
  writeSearch: (update: SearchUpdate) => void;
  scopeBar: Omit<MetaScopeBarProps, "setScope" | "clearScope">;
  hero: ReactNode;
  children: ReactNode;
}) {
  const setScope = (patch: Partial<MetaScope>) =>
    writeSearch((prev) => nextScopeSearch(prev, patch));
  const clearScope = () => setScope(CLEARED_SCOPE);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBarBreadcrumbBar segments={segments} title={title} />

      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-8 pt-3 pb-10")}>
        <div className="flex flex-col gap-5">
          <MetaScopeBar {...scopeBar} setScope={setScope} clearScope={clearScope} />
          {hero}
        </div>
        {children}
      </div>
    </div>
  );
}
