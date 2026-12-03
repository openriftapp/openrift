import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/empty-state";
import {
  PageDescription,
  PageTopBar,
  PageTopBarActions,
  PageTopBarSticky,
  PageTopBarTitle,
} from "@/components/layout/page-top-bar";
import { ShowMoreButton } from "@/components/show-more-button";
import { Callout } from "@/components/ui/callout";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, PAGE_WIDTH } from "@/lib/utils";

interface SubmissionsPageFrameProps {
  back: ReactNode;
  title: ReactNode;
  description: ReactNode;
  action: ReactNode;
  empty: { icon: LucideIcon; title: string; description: string };
  isPending: boolean;
  count: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
  loadMoreLabel: ReactNode;
  children: ReactNode;
}

export function SubmissionsPageFrame({
  back,
  title,
  description,
  action,
  empty,
  isPending,
  count,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  loadMoreLabel,
  children,
}: SubmissionsPageFrameProps) {
  return (
    <>
      <PageTopBarSticky width="capped">
        <PageTopBar>
          {back}
          <PageTopBarTitle>{title}</PageTopBarTitle>
          <PageTopBarActions>{action}</PageTopBarActions>
        </PageTopBar>
      </PageTopBarSticky>

      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-6 pt-3 pb-12")}>
        <PageDescription>{description}</PageDescription>

        {isPending ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : null}

        {!isPending && count === 0 ? (
          <EmptyState icon={empty.icon} title={empty.title} description={empty.description}>
            {action}
          </EmptyState>
        ) : null}

        {count > 0 ? (
          <div>
            <RowList variant="divided" className="[&>li]:py-4">
              {children}
            </RowList>
            {hasNextPage ? (
              <ShowMoreButton pending={isFetchingNextPage} onClick={onLoadMore}>
                {loadMoreLabel}
              </ShowMoreButton>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

interface SubmissionStatusRowProps {
  title: ReactNode;
  subtitle?: ReactNode;
  badges: ReactNode;
  dates: ReactNode;
  explanation?: string | null;
  resolutionNote?: string | null;
  hint?: string | null;
  note?: string | null;
  footer?: ReactNode;
}

export function SubmissionStatusRow({
  title,
  subtitle,
  badges,
  dates,
  explanation,
  resolutionNote,
  hint,
  note,
  footer,
}: SubmissionStatusRowProps) {
  return (
    <RowListItem className="flex-col items-stretch gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          {title}
          {subtitle ? <span className="text-muted-foreground text-sm">{subtitle}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">{badges}</div>
      </div>

      <p className="text-muted-foreground text-sm">{dates}</p>

      {explanation ? <p>{explanation}</p> : null}
      {resolutionNote ? <p>{resolutionNote}</p> : null}
      {!explanation && !resolutionNote && hint ? (
        <p className="text-muted-foreground">{hint}</p>
      ) : null}

      {note ? (
        <Callout variant="inset" className="text-muted-foreground text-sm italic">
          {note}
        </Callout>
      ) : null}

      {footer}
    </RowListItem>
  );
}
