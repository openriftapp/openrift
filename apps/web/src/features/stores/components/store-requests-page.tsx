import { legendDisplayName } from "@openrift/shared/card-name";
import type { StoreRequest } from "@openrift/shared/contracts/store-requests";
import { Link } from "@tanstack/react-router";
import { SearchXIcon } from "lucide-react";
import { Suspense } from "react";

import { EmptyState } from "@/components/empty-state";
import { PageTopBar, PageTopBarActions, PageTopBarSticky } from "@/components/layout/page-top-bar";
import { TopBarBreadcrumbTrail } from "@/components/layout/top-bar-breadcrumb";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { SectionHeading } from "@/components/ui/section-heading";
import { Skeleton } from "@/components/ui/skeleton";
import { CatalogTailNote } from "@/features/cards/components/catalog-tail-note";
import { ImportPrintingLabel } from "@/features/cards/components/printing-label";
import { PrintingThumbnail } from "@/features/cards/components/printing-option-content";
import { useCatalogTailStatus, useFullCatalog } from "@/features/cards/hooks/use-cards";
import { tradePrinting } from "@/features/groups/lib/trade-printing";
import { useStoreCards } from "@/features/stores/hooks/use-store-cards";
import type { StoreRequestAnswer } from "@/features/stores/hooks/use-store-requests";
import {
  useAnswerStoreRequest,
  useStoreRequests,
} from "@/features/stores/hooks/use-store-requests";
import { requestSections } from "@/features/stores/lib/store-requests";
import { useConditionList } from "@/hooks/use-enums";
import { useHydrated } from "@/hooks/use-hydrated";
import { formatCentsInLocale } from "@/lib/format";
import { memberName } from "@/lib/member-name";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

export function StoreRequestsPage({ slug }: { slug: string }) {
  const { data: lists } = useStoreCards(slug);
  const { data, isError } = useStoreRequests(slug);
  const hydrated = useHydrated();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageTopBarSticky width="capped">
        <PageTopBar className="gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <TopBarBreadcrumbTrail
              segments={[
                { label: lists.storeName, link: <Link to="/stores/$slug" params={{ slug }} /> },
                {
                  label: m.stores_cards_title(),
                  link: <Link to="/stores/$slug/cards" params={{ slug }} />,
                },
                { label: m.stores_requests_title() },
              ]}
            />
          </div>
          <PageTopBarActions>
            <Link
              to="/stores/$slug/cards/edit"
              params={{ slug }}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {m.stores_cards_edit()}
            </Link>
          </PageTopBarActions>
        </PageTopBar>
      </PageTopBarSticky>
      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-10 pt-3 pb-10")}>
        {data === undefined && isError ? (
          <EmptyState icon={SearchXIcon} title={m.common_error_generic()} />
        ) : data === undefined || !hydrated ? (
          <Skeleton className="h-64 w-full" />
        ) : data.items.length === 0 ? (
          <EmptyState
            title={m.stores_requests_empty()}
            description={m.stores_requests_empty_description()}
          />
        ) : (
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Requests slug={slug} currency={lists.currency} requests={data.items} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

function Requests({
  slug,
  currency,
  requests,
}: {
  slug: string;
  currency: string;
  requests: readonly StoreRequest[];
}) {
  const catalogTail = useCatalogTailStatus();
  const { open, agreed, closed } = requestSections(requests);
  const sections = [
    { title: m.stores_requests_open(), rows: open },
    { title: m.stores_requests_agreed(), rows: agreed },
    { title: m.stores_requests_closed(), rows: closed },
  ];
  return (
    <>
      {catalogTail.status !== "complete" && (
        <CatalogTailNote
          status={catalogTail.status}
          retry={catalogTail.retry}
          loadingText={m.stores_cards_languages_loading()}
          failedText={m.stores_cards_languages_failed()}
          className="text-muted-foreground text-sm"
        />
      )}
      {sections.map(
        ({ title, rows }) =>
          rows.length > 0 && (
            <section key={title} className="flex flex-col gap-3">
              <SectionHeading count={rows.length}>{title}</SectionHeading>
              <RowList variant="divided">
                {rows.map((request) => (
                  <RequestRow key={request.id} slug={slug} currency={currency} request={request} />
                ))}
              </RowList>
            </section>
          ),
      )}
    </>
  );
}

const CLOSED_LABELS = {
  completed: m.trades_status_completed,
  declined: m.trades_status_declined,
  cancelled: m.trades_status_cancelled,
  expired: m.trades_status_expired,
};

function RequestRow({
  slug,
  currency,
  request,
}: {
  slug: string;
  currency: string;
  request: StoreRequest;
}) {
  const { printingsById, printingsByCardId } = useFullCatalog();
  const conditions = useConditionList();
  const answer = useAnswerStoreRequest(slug);
  const printing = tradePrinting(request, printingsByCardId, printingsById);
  const player = memberName(request.counterparty.name);
  const isSelling = request.role === "giver";
  const details = [
    conditions.find((option) => option.slug === request.condition)?.label,
    request.priceCents === null ? null : formatCentsInLocale(request.priceCents, currency),
  ].filter(Boolean);
  const act = (action: StoreRequestAnswer) => (
    <Button
      key={action}
      size="sm"
      variant={action === "accept" || action === "settle" ? "default" : "outline"}
      disabled={answer.isPending}
      pending={answer.isPending && answer.variables.action === action}
      onClick={() => answer.mutate({ id: request.id, action })}
    >
      {action === "accept"
        ? m.trades_accept()
        : action === "decline"
          ? m.trades_decline()
          : action === "cancel"
            ? m.trades_cancel_trade()
            : isSelling
              ? m.stores_requests_handed_over()
              : m.stores_requests_received()}
    </Button>
  );

  return (
    <RowListItem className="flex-wrap justify-between gap-4">
      <span className="flex min-w-0 items-center gap-3">
        {printing !== undefined && <PrintingThumbnail printing={printing} className="h-10" />}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium">
            {request.quantity}× {printing === undefined ? "" : legendDisplayName(printing.card)}
          </span>
          {printing !== undefined && (
            <span className="text-muted-foreground text-sm">
              <ImportPrintingLabel printing={printing} />
              {details.length > 0 && ` · ${details.join(" · ")}`}
            </span>
          )}
          <span className="text-muted-foreground text-sm">
            {isSelling
              ? m.stores_requests_wants_to_buy({ player })
              : m.stores_requests_offers({ player })}
          </span>
          {request.staffName !== null && (
            <span className="text-muted-foreground text-sm">
              {m.stores_requests_answered_by({ name: request.staffName })}
            </span>
          )}
        </span>
      </span>
      <span className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        {request.status === "pending" ? (
          printing !== undefined && [act("accept"), act("decline")]
        ) : request.status === "reserved" ? (
          <>
            {request.viewerSyncAppliedAt === null ? (
              act("settle")
            ) : (
              <span className="text-muted-foreground text-sm">
                {m.trades_waiting_on_name({ name: player })}
              </span>
            )}
            {request.viewerSyncAppliedAt === null &&
              request.counterpartySyncAppliedAt === null &&
              act("cancel")}
          </>
        ) : (
          <Badge variant="outline">{CLOSED_LABELS[request.status]()}</Badge>
        )}
      </span>
    </RowListItem>
  );
}
