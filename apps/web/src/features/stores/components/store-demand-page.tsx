import { legendDisplayName } from "@openrift/shared/card-name";
import { STORE_CARD_QUANTITY_MAX } from "@openrift/shared/contracts/store-cards";
import { formatDay } from "@openrift/shared/format-date";
import type { StoreDemandCard, StoreDemandResponse } from "@openrift/shared/types/api/store-demand";
import type { Printing } from "@openrift/shared/types/catalog";
import { Link } from "@tanstack/react-router";
import { DownloadIcon, SearchXIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Suspense, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { PageTopBar, PageTopBarActions, PageTopBarSticky } from "@/components/layout/page-top-bar";
import { TopBarBreadcrumbTrail } from "@/components/layout/top-bar-breadcrumb";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ExpandToggle } from "@/components/ui/expand-toggle";
import { RowListItem } from "@/components/ui/row-list";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Skeleton } from "@/components/ui/skeleton";
import { ImportPrintingLabel } from "@/features/cards/components/printing-label";
import {
  PreferredPrintingThumbnail,
  PrintingThumbnail,
} from "@/features/cards/components/printing-option-content";
import { useCatalogTailStatus, useFullCatalog } from "@/features/cards/hooks/use-cards";
import { BuyCardDialog, SellCardDialog } from "@/features/stores/components/store-card-add-dialog";
import { StoreCardList } from "@/features/stores/components/store-card-list";
import { StoreOfferersDialog } from "@/features/stores/components/store-offerers-dialog";
import { useStoreCards } from "@/features/stores/hooks/use-store-cards";
import { useRecordStoreUsage, useStoreDemand } from "@/features/stores/hooks/use-store-demand";
import type { DemandOrder } from "@/features/stores/lib/store-demand";
import { inOrder, versionChoices } from "@/features/stores/lib/store-demand";
import { decimalSignOf, demandCsv } from "@/features/stores/lib/store-list-csv";
import { useHydrated } from "@/hooks/use-hydrated";
import { useScopeEffect } from "@/hooks/use-scope-effect";
import { downloadCsv } from "@/lib/download";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";

interface DemandAction {
  kind: "sell" | "buy" | "offerers";
  card: StoreDemandCard;
}

export function StoreDemandPage({ slug }: { slug: string }) {
  const { data: lists } = useStoreCards(slug);
  const { data, isError } = useStoreDemand(slug);
  const hydrated = useHydrated();
  const recordUsage = useRecordStoreUsage(slug);
  const isShown = data?.isIncluded === true && data.groupCount > 0;

  useScopeEffect(isShown, () => {
    if (isShown) {
      recordUsage("demand-open");
    }
  });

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
                { label: m.store_demand_title() },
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
        ) : (
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Demand slug={slug} data={data} recordUsage={recordUsage} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

function Demand({
  slug,
  data,
  recordUsage,
}: {
  slug: string;
  data: StoreDemandResponse;
  recordUsage: ReturnType<typeof useRecordStoreUsage>;
}) {
  const { data: lists } = useStoreCards(slug);
  const catalog = useFullCatalog();
  const canDownload = useCatalogTailStatus().status === "complete";
  const [order, setOrder] = useState<DemandOrder>("players");
  const [action, setAction] = useState<DemandAction | null>(null);
  const { printingsById, printingsByCardId } = catalog;

  const selling = new Map<string, number>();
  for (const { printingId, copyIds } of lists.selling) {
    const cardId = printingsById[printingId]?.cardId;
    if (cardId !== undefined) {
      selling.set(cardId, (selling.get(cardId) ?? 0) + copyIds.length);
    }
  }
  const buying = new Map<string, number>();
  for (const { cardId, quantity } of lists.buying) {
    buying.set(cardId, (buying.get(cardId) ?? 0) + quantity);
  }

  const upcoming = data.upcoming.map(({ name, from }) => (
    <p key={name} className="text-muted-foreground">
      {m.store_demand_upcoming({ group: name, day: formatDay(from) })}
    </p>
  ));

  if (!data.isIncluded) {
    return <EmptyState title={m.store_demand_not_included()} />;
  }
  if (data.groupCount === 0) {
    return upcoming.length > 0 ? (
      <div>{upcoming}</div>
    ) : (
      <EmptyState title={m.store_demand_no_group()} description={m.store_demand_no_group_hint()}>
        <Link
          to="/stores/$slug/groups"
          params={{ slug }}
          className={buttonVariants({ variant: "outline" })}
        >
          {m.stores_groups_heading()}
        </Link>
      </EmptyState>
    );
  }

  const download = (rows: readonly StoreDemandCard[], name: string) => {
    recordUsage("demand-export");
    downloadCsv(
      `\uFEFF${demandCsv(rows, catalog, decimalSignOf(getLocale()))}`,
      `${slug}-${name}.csv`,
    );
  };
  const downloadButton = (rows: readonly StoreDemandCard[], name: string) => (
    <Button
      variant="outline"
      size="sm"
      disabled={!canDownload || rows.length === 0}
      onClick={() => download(rows, name)}
    >
      <DownloadIcon />
      {m.stores_import_download()}
    </Button>
  );
  const open = (kind: DemandAction["kind"], card: StoreDemandCard) => {
    if (kind === "offerers") {
      recordUsage("demand-offerers");
    }
    setAction({ kind, card });
  };
  const choices =
    action === null
      ? []
      : versionChoices(action.card, printingsByCardId.get(action.card.cardId) ?? []);
  const [firstChoice] = choices;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="text-muted-foreground max-w-prose">
          <p>{m.store_demand_intro()}</p>
          {upcoming}
        </div>
        <SimpleSelect<DemandOrder>
          label={m.store_demand_order()}
          size="sm"
          items={[
            { value: "players", label: m.store_demand_order_players() },
            { value: "newest", label: m.store_demand_order_newest() },
          ]}
          value={order}
          onChange={setOrder}
        />
      </div>
      <StoreCardList
        id="wanted"
        title={m.store_demand_wanted()}
        count={data.wanted.length}
        actions={downloadButton(data.wanted, "wanted-by-players")}
      >
        {inOrder(data.wanted, order).map((card) => (
          <DemandRow
            key={card.cardId}
            card={card}
            printings={printingsByCardId.get(card.cardId) ?? []}
            printingsById={printingsById}
            listed={
              selling.has(card.cardId)
                ? m.store_demand_you_sell({ count: selling.get(card.cardId) ?? 0 })
                : null
            }
          >
            <Button variant="outline" size="sm" onClick={() => open("sell", card)}>
              {m.store_demand_sell()}
            </Button>
          </DemandRow>
        ))}
      </StoreCardList>
      <StoreCardList
        id="offered"
        title={m.store_demand_offered()}
        count={data.offered.length}
        actions={downloadButton(data.offered, "offered-by-players")}
      >
        {inOrder(data.offered, order).map((card) => (
          <DemandRow
            key={card.cardId}
            card={card}
            printings={printingsByCardId.get(card.cardId) ?? []}
            printingsById={printingsById}
            listed={
              buying.has(card.cardId)
                ? m.store_demand_you_buy({ count: buying.get(card.cardId) ?? 0 })
                : null
            }
          >
            <Button variant="ghost" size="sm" onClick={() => open("offerers", card)}>
              {m.store_demand_offerers()}
            </Button>
            <Button variant="outline" size="sm" onClick={() => open("buy", card)}>
              {m.store_demand_buy()}
            </Button>
          </DemandRow>
        ))}
      </StoreCardList>

      {action?.kind === "offerers" && firstChoice !== undefined && (
        <StoreOfferersDialog
          slug={slug}
          cardId={action.card.cardId}
          cardName={legendDisplayName(firstChoice.card)}
          onClose={() => setAction(null)}
        />
      )}
      {action?.kind === "sell" && firstChoice !== undefined && (
        <SellCardDialog
          slug={slug}
          printing={firstChoice}
          choices={choices}
          currency={lists.currency}
          maxQuantity={STORE_CARD_QUANTITY_MAX}
          onAdded={() => recordUsage("demand-sell")}
          onClose={() => setAction(null)}
        />
      )}
      {action?.kind === "buy" && firstChoice !== undefined && (
        <BuyCardDialog
          slug={slug}
          printing={firstChoice}
          choices={choices}
          currency={lists.currency}
          maxQuantity={STORE_CARD_QUANTITY_MAX}
          onAdded={() => recordUsage("demand-buy")}
          onClose={() => setAction(null)}
        />
      )}
    </>
  );
}

function countsText({ players, copies }: { players: number; copies: number }): string {
  return `${m.store_demand_players({ count: players })} · ${m.store_demand_copies({ count: copies })}`;
}

function DemandRow({
  card,
  printings,
  printingsById,
  listed,
  children,
}: {
  card: StoreDemandCard;
  printings: readonly Printing[];
  printingsById: Record<string, Printing>;
  listed: string | null;
  children: ReactNode;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [printing] = printings;
  if (printing === undefined) {
    return null;
  }
  const [only] = card.versions;
  const named =
    card.versions.length === 1 && only !== undefined && only.printingId !== null
      ? printingsById[only.printingId]
      : undefined;
  const versionName = ({ printingId, isLimited }: StoreDemandCard["versions"][number]) => {
    const version = printingId === null ? undefined : printingsById[printingId];
    if (version !== undefined) {
      return <ImportPrintingLabel printing={version} />;
    }
    return isLimited ? m.store_demand_version_some() : m.stores_cards_version_any();
  };

  return (
    <RowListItem className="flex-wrap justify-between gap-x-4 gap-y-2">
      <span className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        {named === undefined ? (
          <PreferredPrintingThumbnail cardId={card.cardId} className="h-10" />
        ) : (
          <PrintingThumbnail printing={named} className="h-10" />
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{legendDisplayName(printing.card)}</span>
            {card.isNew && <Badge variant="success">{m.store_demand_new()}</Badge>}
          </span>
          <span className="text-muted-foreground text-sm">
            {[countsText(card), listed].filter(Boolean).join(" · ")}
          </span>
          {card.versions.length === 1 ? (
            <span className="text-muted-foreground text-sm">
              {only !== undefined && versionName(only)}
            </span>
          ) : (
            <ExpandToggle
              expanded={isExpanded}
              className="text-muted-foreground self-start text-sm"
              onClick={() => setIsExpanded((value) => !value)}
            >
              {m.store_demand_versions({ count: card.versions.length })}
            </ExpandToggle>
          )}
          {isExpanded && (
            <ul className="text-muted-foreground flex flex-col gap-1 ps-5 text-sm">
              {card.versions.map((version) => (
                <li
                  key={version.printingId ?? (version.isLimited ? "some" : "any")}
                  className="flex flex-wrap gap-x-2"
                >
                  {versionName(version)}
                  <span>{countsText(version)}</span>
                </li>
              ))}
            </ul>
          )}
        </span>
      </span>
      <span className="flex shrink-0 flex-wrap gap-2">{children}</span>
    </RowListItem>
  );
}
