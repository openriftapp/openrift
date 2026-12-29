import { legendDisplayName } from "@openrift/shared/card-name";
import type { StoreCardListsResponse } from "@openrift/shared/types/api/store-cards";
import type { Printing } from "@openrift/shared/types/catalog";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { SearchXIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Suspense, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { PageTopBar, PageTopBarActions, PageTopBarSticky } from "@/components/layout/page-top-bar";
import { TopBarBreadcrumbTrail } from "@/components/layout/top-bar-breadcrumb";
import { ShowMoreButton } from "@/components/show-more-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { SectionHeading } from "@/components/ui/section-heading";
import { Skeleton } from "@/components/ui/skeleton";
import { CatalogTailNote } from "@/features/cards/components/catalog-tail-note";
import { ImportPrintingLabel } from "@/features/cards/components/printing-label";
import {
  PreferredPrintingThumbnail,
  PrintingThumbnail,
} from "@/features/cards/components/printing-option-content";
import { useCatalogTailStatus, useFullCatalog } from "@/features/cards/hooks/use-cards";
import { useStoreCardLists } from "@/features/stores/hooks/use-store-card-lists";
import { useMyStores } from "@/features/stores/hooks/use-store-management";
import { countCards, matchesFirst } from "@/features/stores/lib/store-card-lists";
import { storeQueryOptions } from "@/features/stores/lib/store-queries";
import { useConditionList } from "@/hooks/use-enums";
import { useScopeEffect } from "@/hooks/use-scope-effect";
import { formatCentsInLocale } from "@/lib/format";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const PREVIEW_ROWS = 50;

export function StoreCardsPage({ slug }: { slug: string }) {
  const { data: detail } = useSuspenseQuery(storeQueryOptions(slug));
  const { data: mine } = useMyStores();
  const { data, isError } = useStoreCardLists(slug);
  const isManager = mine?.stores.some((own) => own.slug === slug) ?? false;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageTopBarSticky width="capped">
        <PageTopBar className="gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <TopBarBreadcrumbTrail
              segments={[
                { label: detail.store.name, link: <Link to="/stores/$slug" params={{ slug }} /> },
                { label: m.stores_cards_title() },
              ]}
            />
          </div>
          {isManager && (
            <PageTopBarActions>
              <Link
                to="/stores/$slug/cards/edit"
                params={{ slug }}
                className={buttonVariants({ size: "sm" })}
              >
                {m.stores_cards_edit()}
              </Link>
            </PageTopBarActions>
          )}
        </PageTopBar>
      </PageTopBarSticky>
      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-10 pt-3 pb-10")}>
        {data === undefined ? (
          isError ? (
            <EmptyState icon={SearchXIcon} title={m.common_error_generic()} />
          ) : (
            <Skeleton className="h-64 w-full" />
          )
        ) : (
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <CardLists data={data} isManager={isManager} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

function CardLists({ data, isManager }: { data: StoreCardListsResponse; isManager: boolean }) {
  const { printingsById, printingsByCardId } = useFullCatalog();
  const conditions = useConditionList();
  const catalogTail = useCatalogTailStatus();
  const { hash } = useLocation();
  const { currency, selling, buying } = data;

  // The router looks for the section before the lists have loaded.
  useScopeEffect(hash, () => {
    if (hash === "selling" || hash === "buying") {
      document.querySelector(`#${hash}`)?.scrollIntoView({ block: "start" });
    }
  });

  if (!selling?.length && !buying?.length) {
    return (
      <EmptyState
        title={m.stores_cards_nothing_shown()}
        description={
          isManager
            ? m.stores_cards_nothing_shown_manager()
            : m.stores_cards_nothing_shown_description()
        }
      />
    );
  }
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
      {selling !== null && selling.length > 0 && (
        <CardList id="selling" title={m.stores_cards_selling()} count={countCards(selling)}>
          {matchesFirst(selling).map((row) => {
            const condition = conditions.find((option) => option.slug === row.condition)?.label;
            return (
              <CardRow
                key={`${row.printingId}-${row.condition}-${row.priceCents}`}
                printing={printingsById[row.printingId]}
                quantity={m.stores_cards_available({ count: row.quantity })}
                condition={condition}
                match={row.isMatch ? m.stores_cards_match_wishlist() : null}
                priceCents={row.priceCents}
                currency={currency}
              />
            );
          })}
        </CardList>
      )}
      {buying !== null && buying.length > 0 && (
        <CardList id="buying" title={m.stores_cards_buying()} count={countCards(buying)}>
          {matchesFirst(buying).map((row) => (
            <CardRow
              key={row.printingId ?? row.cardId}
              printing={
                row.printingId === null
                  ? printingsByCardId.get(row.cardId)?.[0]
                  : printingsById[row.printingId]
              }
              anyVersionOf={row.printingId === null ? row.cardId : undefined}
              quantity={m.stores_cards_wanted({ count: row.quantity })}
              match={row.isMatch ? m.stores_cards_match_tradelist() : null}
              priceCents={row.priceCents}
              currency={currency}
            />
          ))}
        </CardList>
      )}
    </>
  );
}

function CardList({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count: number;
  children: ReactNode[];
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  return (
    <section id={id} className="flex scroll-mt-28 flex-col gap-3">
      <SectionHeading count={count}>{title}</SectionHeading>
      <RowList variant="divided">{isExpanded ? children : children.slice(0, PREVIEW_ROWS)}</RowList>
      {children.length > PREVIEW_ROWS && (
        <ShowMoreButton
          count={children.length}
          expanded={isExpanded}
          onClick={() => setIsExpanded((value) => !value)}
        />
      )}
    </section>
  );
}

function CardRow({
  printing,
  anyVersionOf,
  quantity,
  condition,
  match,
  priceCents,
  currency,
}: {
  printing: Printing | undefined;
  /** The card, when the store takes any version of it. */
  anyVersionOf?: string;
  quantity: string;
  condition?: string;
  match: string | null;
  priceCents: number | null;
  currency: string;
}) {
  if (printing === undefined) {
    return null;
  }
  return (
    <RowListItem className="justify-between gap-4">
      <span className="flex min-w-0 items-center gap-3">
        {anyVersionOf === undefined ? (
          <PrintingThumbnail printing={printing} className="h-10" />
        ) : (
          <PreferredPrintingThumbnail cardId={anyVersionOf} className="h-10" />
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{legendDisplayName(printing.card)}</span>
            {match !== null && <Badge variant="success">{match}</Badge>}
          </span>
          <span className="text-muted-foreground text-sm">
            {anyVersionOf === undefined ? (
              <ImportPrintingLabel printing={printing} />
            ) : (
              m.stores_cards_version_any()
            )}
          </span>
          <span className="text-muted-foreground text-sm">
            {[condition, quantity].filter(Boolean).join(" · ")}
          </span>
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 text-right tabular-nums",
          priceCents === null ? "text-muted-foreground text-sm" : "font-medium",
        )}
      >
        {priceCents === null
          ? m.stores_cards_price_ask()
          : formatCentsInLocale(priceCents, currency)}
      </span>
    </RowListItem>
  );
}
