import { legendDisplayName } from "@openrift/shared/card-name";
import type { StoreRequestLine } from "@openrift/shared/contracts/store-requests";
import type { StoreDetailResponse } from "@openrift/shared/types/api/store";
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
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { RowListItem } from "@/components/ui/row-list";
import { Skeleton } from "@/components/ui/skeleton";
import { CatalogTailNote } from "@/features/cards/components/catalog-tail-note";
import { ImportPrintingLabel } from "@/features/cards/components/printing-label";
import {
  PreferredPrintingThumbnail,
  PrintingThumbnail,
} from "@/features/cards/components/printing-option-content";
import { useCatalogTailStatus, useFullCatalog } from "@/features/cards/hooks/use-cards";
import { tradePrinting } from "@/features/groups/lib/trade-printing";
import { StoreCardList } from "@/features/stores/components/store-card-list";
import { PlayerGroup } from "@/features/stores/components/store-profile-aside";
import type { StoreRequestChoice } from "@/features/stores/components/store-request-dialog";
import { StoreRequestDialog } from "@/features/stores/components/store-request-dialog";
import { useStoreCardLists } from "@/features/stores/hooks/use-store-card-lists";
import { useMyStores } from "@/features/stores/hooks/use-store-management";
import { useSendStoreRequest } from "@/features/stores/hooks/use-store-requests";
import { countCards, matchesFirst } from "@/features/stores/lib/store-card-lists";
import { storeQueryOptions } from "@/features/stores/lib/store-queries";
import { useConditionList } from "@/hooks/use-enums";
import { useScopeEffect } from "@/hooks/use-scope-effect";
import { formatCentsInLocale } from "@/lib/format";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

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
                to="/stores/$slug/cards/requests"
                params={{ slug }}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {m.stores_requests_title()}
              </Link>
              <Link
                to="/stores/$slug/cards/demand"
                params={{ slug }}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {m.store_demand_title()}
              </Link>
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
            <CardLists
              slug={slug}
              data={data}
              isManager={isManager}
              canRequest={mine !== undefined && !isManager}
              groups={detail.profile?.groups ?? []}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}

type StoreGroups = NonNullable<StoreDetailResponse["profile"]>["groups"];

function CardLists({
  slug,
  data,
  isManager,
  canRequest,
  groups,
}: {
  slug: string;
  data: StoreCardListsResponse;
  isManager: boolean;
  canRequest: boolean;
  groups: StoreGroups;
}) {
  const { printingsById, printingsByCardId } = useFullCatalog();
  const conditions = useConditionList();
  const catalogTail = useCatalogTailStatus();
  const { hash } = useLocation();
  const { currency, selling, buying, requestGroup, accountUserId } = data;
  const contact =
    !canRequest || requestGroup === null || accountUserId === null
      ? null
      : { slug, storeName: data.storeName, groupName: requestGroup.name, accountUserId };

  // The router looks for the section before the lists have loaded.
  useScopeEffect(hash, () => {
    if (hash === "selling" || hash === "buying") {
      document.querySelector(`#${hash}`)?.scrollIntoView({ block: "start" });
    }
  });

  const joinPrompt = requestGroup === null && !isManager && groups.length > 0 && (
    <section className="flex flex-col gap-4">
      <p>{m.stores_request_join()}</p>
      {groups.map((group) => (
        <PlayerGroup
          key={group.id}
          slug={slug}
          group={group}
          signInRedirect={`/stores/${slug}/cards`}
        />
      ))}
    </section>
  );

  if (!selling?.length && !buying?.length) {
    return (
      <>
        {joinPrompt}
        <EmptyState
          title={m.stores_cards_nothing_shown()}
          description={
            isManager
              ? m.stores_cards_nothing_shown_manager()
              : m.stores_cards_nothing_shown_description()
          }
        />
      </>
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
      {joinPrompt}
      {selling !== null && selling.length > 0 && (
        <StoreCardList id="selling" title={m.stores_cards_selling()} count={countCards(selling)}>
          {matchesFirst(selling).map((row) => {
            const condition = conditions.find((option) => option.slug === row.condition)?.label;
            return (
              <CardRow
                key={`${row.printingId}-${row.condition}-${row.priceCents}`}
                printing={printingsById[row.printingId]}
                quantity={
                  row.quantity === 0 ? undefined : m.stores_cards_available({ count: row.quantity })
                }
                condition={condition}
                match={row.isMatch ? m.stores_cards_match_wishlist() : null}
                priceCents={row.priceCents}
                currency={currency}
                action={
                  contact !== null && (
                    <RequestAction
                      contact={contact}
                      mode="request"
                      live={row.request}
                      choices={[{ printingId: row.printingId, quantity: row.quantity }]}
                      line={(printingId, quantity) => ({
                        list: "selling",
                        printingId,
                        condition: row.condition,
                        priceCents: row.priceCents,
                        quantity,
                      })}
                    />
                  )
                }
              />
            );
          })}
        </StoreCardList>
      )}
      {buying !== null && buying.length > 0 && (
        <StoreCardList id="buying" title={m.stores_cards_buying()} count={countCards(buying)}>
          {matchesFirst(buying).map((row) => (
            <CardRow
              key={row.printingId ?? row.cardId}
              printing={
                row.printingId === null
                  ? printingsByCardId.get(row.cardId)?.[0]
                  : tradePrinting(
                      { cardId: row.cardId, printingId: row.printingId },
                      printingsByCardId,
                      printingsById,
                    )
              }
              anyVersionOf={row.printingId === null ? row.cardId : undefined}
              quantity={m.stores_cards_wanted({ count: row.quantity })}
              match={row.isMatch ? m.stores_cards_match_tradelist() : null}
              priceCents={row.priceCents}
              currency={currency}
              action={
                contact !== null && (
                  <RequestAction
                    contact={contact}
                    mode="offer"
                    live={row.request}
                    cardId={row.cardId}
                    choices={row.offerable.map((copies) => ({
                      printingId: copies.printingId,
                      quantity: Math.min(copies.quantity, row.quantity),
                    }))}
                    shareHint={row.isMatch}
                    line={(printingId, quantity) => ({
                      list: "buying",
                      wantedPrintingId: row.printingId,
                      cardId: row.cardId,
                      printingId,
                      quantity,
                    })}
                  />
                )
              }
            />
          ))}
        </StoreCardList>
      )}
    </>
  );
}

interface StoreContact {
  slug: string;
  storeName: string;
  groupName: string;
  accountUserId: string;
}

function RequestAction({
  contact,
  mode,
  live,
  cardId,
  choices,
  shareHint = false,
  line,
}: {
  contact: StoreContact;
  mode: "request" | "offer";
  live: { status: "pending" | "reserved" } | null;
  cardId?: string;
  choices: readonly { printingId: string; quantity: number }[];
  shareHint?: boolean;
  line: (printingId: string, quantity: number) => StoreRequestLine;
}) {
  const { printingsById, printingsByCardId } = useFullCatalog();
  const send = useSendStoreRequest(contact.slug);
  const [isOpen, setIsOpen] = useState(false);

  if (live !== null) {
    return (
      <Link
        to="/trades/$userId"
        params={{ userId: contact.accountUserId }}
        search={{ from: undefined }}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        {live.status === "reserved"
          ? m.stores_request_agreed()
          : mode === "request"
            ? m.trades_status_requested()
            : m.trades_status_offered()}
      </Link>
    );
  }

  const options: StoreRequestChoice[] = choices.flatMap(({ printingId, quantity }) => {
    const printing =
      cardId === undefined
        ? printingsById[printingId]
        : tradePrinting({ cardId, printingId }, printingsByCardId, printingsById);
    return printing === undefined || quantity < 1 ? [] : [{ printing, max: quantity }];
  });
  const [first, ...rest] = options;
  if (first === undefined) {
    return shareHint ? (
      <span className="text-muted-foreground max-w-48 text-sm">
        {m.stores_offer_share_hint({ group: contact.groupName })}
      </span>
    ) : null;
  }
  async function confirm(printingId: string, quantity: number) {
    if (await runReportedMutation(() => send.mutateAsync(line(printingId, quantity)))) {
      setIsOpen(false);
    }
  }
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          send.reset();
          setIsOpen(true);
        }}
      >
        {mode === "request" ? m.stores_request_button() : m.stores_offer_button()}
      </Button>
      {isOpen && (
        <StoreRequestDialog
          mode={mode}
          storeName={contact.storeName}
          cardName={legendDisplayName(first.printing.card)}
          choices={[first, ...rest]}
          pending={send.isPending}
          error={send.error}
          onClose={() => setIsOpen(false)}
          onConfirm={(printingId, quantity) => void confirm(printingId, quantity)}
        />
      )}
    </>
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
  action,
}: {
  printing: Printing | undefined;
  /** The card, when the store takes any version of it. */
  anyVersionOf?: string;
  quantity: string | undefined;
  condition?: string;
  match: string | null;
  priceCents: number | null;
  currency: string;
  action?: ReactNode;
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
      <span className="flex shrink-0 flex-col items-end gap-2">
        <span
          className={cn(
            "text-right tabular-nums",
            priceCents === null ? "text-muted-foreground text-sm" : "font-medium",
          )}
        >
          {priceCents === null
            ? m.stores_cards_price_ask()
            : formatCentsInLocale(priceCents, currency)}
        </span>
        {action}
      </span>
    </RowListItem>
  );
}
