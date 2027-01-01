import { legendDisplayName } from "@openrift/shared/card-name";
import {
  STORE_CARD_QUANTITY_MAX,
  STORE_CARD_STOCK_MAX,
  storeCurrencySchema,
} from "@openrift/shared/contracts/store-cards";
import { formatDay } from "@openrift/shared/format-date";
import { FREE_LIST_CARDS_MAX } from "@openrift/shared/store-pro";
import type {
  StoreBuying,
  StoreCardsResponse,
  StoreCurrency,
  StoreListVisibility,
  StoreSelling,
} from "@openrift/shared/types/api/store-cards";
import type { Printing } from "@openrift/shared/types/catalog";
import { Link } from "@tanstack/react-router";
import { DownloadIcon, Trash2Icon, ScanLineIcon, UploadIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Suspense, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { PageTopBar, PageTopBarActions, PageTopBarSticky } from "@/components/layout/page-top-bar";
import { TopBarBreadcrumbTrail } from "@/components/layout/top-bar-breadcrumb";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { SectionHeading } from "@/components/ui/section-heading";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Skeleton } from "@/components/ui/skeleton";
import { ImportPrintingLabel } from "@/features/cards/components/printing-label";
import {
  PreferredPrintingThumbnail,
  PrintingThumbnail,
} from "@/features/cards/components/printing-option-content";
import { PrintingSearch } from "@/features/cards/components/printing-search";
import { useCatalogTailStatus, useFullCatalog } from "@/features/cards/hooks/use-cards";
import { StoreApiKeysSection } from "@/features/stores/components/store-api-keys-section";
import { BuyCardDialog, SellCardDialog } from "@/features/stores/components/store-card-add-dialog";
import { StoreImportDialog } from "@/features/stores/components/store-import-dialog";
import type { StoreListSide } from "@/features/stores/components/store-import-dialog";
import {
  useSellCard,
  useSetSellingPrice,
  useSetStoreCurrency,
  useSetStoreListVisibility,
  useStopBuying,
  useStopSelling,
  useStoreCards,
  useUpdateBuying,
} from "@/features/stores/hooks/use-store-cards";
import { parsePriceInput, priceInputText } from "@/features/stores/lib/price-input";
import { buyingCsv, decimalSignOf, sellingCsv } from "@/features/stores/lib/store-list-csv";
import { useConditionList } from "@/hooks/use-enums";
import { useFeatureEnabled } from "@/hooks/use-feature-flags";
import { useHydrated } from "@/hooks/use-hydrated";
import { downloadCsv } from "@/lib/download";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";

export function StoreCardsEditPage({ slug }: { slug: string }) {
  const { data } = useStoreCards(slug);
  const setCurrency = useSetStoreCurrency();
  const hydrated = useHydrated();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageTopBarSticky width="capped">
        <PageTopBar className="gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <TopBarBreadcrumbTrail
              segments={[
                { label: data.storeName, link: <Link to="/stores/$slug" params={{ slug }} /> },
                {
                  label: m.stores_cards_title(),
                  link: <Link to="/stores/$slug/cards" params={{ slug }} />,
                },
                { label: m.stores_cards_edit() },
              ]}
            />
          </div>
          <PageTopBarActions>
            <SimpleSelect<StoreCurrency>
              label={m.stores_cards_currency()}
              size="sm"
              items={storeCurrencySchema.options.map((value) => ({ value, label: value }))}
              value={data.currency}
              disabled={setCurrency.isPending}
              onChange={(currency) => setCurrency.mutate({ slug, currency })}
            />
          </PageTopBarActions>
        </PageTopBar>
      </PageTopBarSticky>
      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-10 pt-3 pb-10")}>
        {data.storePro.status === "trial" && data.storePro.lastDay !== null && (
          <p className="text-muted-foreground">
            {m.stores_pro_trial_note({ day: formatDay(data.storePro.lastDay) })}
          </p>
        )}
        {hydrated ? (
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <CardSections slug={slug} data={data} />
          </Suspense>
        ) : (
          <Skeleton className="h-64 w-full" />
        )}
      </div>
    </div>
  );
}

function CardSections({ slug, data }: { slug: string; data: StoreCardsResponse }) {
  const catalog = useFullCatalog();
  const { allPrintings, printingsById, printingsByCardId } = catalog;
  const [adding, setAdding] = useState<{ side: "sell" | "buy"; printing: Printing } | null>(null);
  const [importing, setImporting] = useState<StoreListSide | null>(null);
  const close = () => setAdding(null);
  const canScan = useFeatureEnabled("scanner");
  const isFree = data.storePro.status === "free";
  const sellCount = data.selling.reduce((sum, row) => sum + row.copyIds.length, 0);
  const buyCount = data.buying.reduce((sum, row) => sum + row.quantity, 0);
  const roomFor = (count: number) =>
    isFree ? Math.max(0, FREE_LIST_CARDS_MAX - count) : Number.POSITIVE_INFINITY;
  const sellRoom = roomFor(sellCount);
  const buyRoom = roomFor(buyCount);
  const decimalSign = decimalSignOf(getLocale());
  const canDownload = useCatalogTailStatus().status === "complete";
  const saveCsv = (csv: string, name: string) => downloadCsv(`\uFEFF${csv}`, `${slug}-${name}.csv`);
  const copiesByPrinting = new Map<string, number>();
  for (const { printingId, copyIds } of data.selling) {
    copiesByPrinting.set(printingId, (copiesByPrinting.get(printingId) ?? 0) + copyIds.length);
  }

  return (
    <>
      <CardSection
        onUpload={() => setImporting("sell")}
        canDownload={canDownload}
        onDownload={() => saveCsv(sellingCsv(data.selling, catalog, decimalSign), "for-sale")}
        title={m.stores_cards_selling()}
        count={sellCount}
        isFree={isFree}
        emptyText={m.stores_cards_selling_empty()}
        scan={
          canScan &&
          (isFree ? (
            <Button variant="outline" size="sm" disabled>
              <ScanLineIcon />
              {m.scan_top_bar_title()}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              render={<Link to="/scan" search={{ store: slug }} />}
              nativeButton={false}
            >
              <ScanLineIcon />
              {m.scan_top_bar_title()}
            </Button>
          ))
        }
        audience={
          <VisibilitySelect slug={slug} list="selling" visibility={data.sellingVisibility} />
        }
        search={
          <PrintingSearch
            key={`sell-${data.selling.length}`}
            label={m.stores_cards_sell_search()}
            disabled={sellRoom === 0}
            allPrintings={allPrintings}
            onSelect={(printing) => setAdding({ side: "sell", printing })}
          />
        }
      >
        {data.selling.map((row) => (
          <SellingItem
            key={row.copyIds[0]}
            slug={slug}
            row={row}
            spare={Math.min(
              sellRoom,
              STORE_CARD_STOCK_MAX - (copiesByPrinting.get(row.printingId) ?? 0),
            )}
            printing={printingsById[row.printingId]}
            currency={data.currency}
          />
        ))}
      </CardSection>
      <CardSection
        onUpload={() => setImporting("buy")}
        canDownload={canDownload}
        onDownload={() => saveCsv(buyingCsv(data.buying, catalog, decimalSign), "wanted")}
        title={m.stores_cards_buying()}
        count={buyCount}
        isFree={isFree}
        emptyText={m.stores_cards_buying_empty()}
        audience={<VisibilitySelect slug={slug} list="buying" visibility={data.buyingVisibility} />}
        search={
          <PrintingSearch
            key={`buy-${data.buying.length}`}
            label={m.stores_cards_buy_search()}
            disabled={buyRoom === 0}
            allPrintings={allPrintings}
            onSelect={(printing) => setAdding({ side: "buy", printing })}
          />
        }
      >
        {data.buying.map((row) => (
          <BuyingItem
            key={row.id}
            slug={slug}
            row={row}
            room={buyRoom}
            printing={
              row.printingId === null
                ? printingsByCardId.get(row.cardId)?.[0]
                : printingsById[row.printingId]
            }
            currency={data.currency}
          />
        ))}
      </CardSection>
      {data.canManageApiKeys && <StoreApiKeysSection slug={slug} hasStorePro={!isFree} />}
      {importing !== null && (
        <StoreImportDialog
          slug={slug}
          side={importing}
          data={data}
          onClose={() => setImporting(null)}
        />
      )}
      {adding?.side === "sell" && (
        <SellCardDialog
          slug={slug}
          printing={adding.printing}
          currency={data.currency}
          maxQuantity={Math.min(STORE_CARD_QUANTITY_MAX, sellRoom)}
          onClose={close}
        />
      )}
      {adding?.side === "buy" && (
        <BuyCardDialog
          slug={slug}
          printing={adding.printing}
          currency={data.currency}
          maxQuantity={Math.min(STORE_CARD_QUANTITY_MAX, buyRoom)}
          onClose={close}
        />
      )}
    </>
  );
}

function VisibilitySelect({
  slug,
  list,
  visibility,
}: {
  slug: string;
  list: "selling" | "buying";
  visibility: StoreListVisibility;
}) {
  const setVisibility = useSetStoreListVisibility();
  const id = `store-cards-visibility-${list}`;
  return (
    <Field orientation="horizontal" className="w-auto self-start">
      <FieldLabel htmlFor={id}>{m.stores_cards_visibility()}</FieldLabel>
      <SimpleSelect<StoreListVisibility>
        id={id}
        size="sm"
        items={[
          { value: "private", label: m.stores_cards_visibility_private() },
          { value: "groups", label: m.stores_cards_visibility_groups() },
          { value: "public", label: m.stores_cards_visibility_public() },
        ]}
        value={visibility}
        disabled={setVisibility.isPending}
        onChange={(next) => setVisibility.mutate({ slug, list, visibility: next })}
      />
    </Field>
  );
}

function CardSection({
  title,
  count,
  isFree,
  emptyText,
  audience,
  search,
  scan,
  onUpload,
  onDownload,
  canDownload,
  children,
}: {
  title: string;
  count: number;
  /** Without Store Pro: a limited list, filled by hand. */
  isFree: boolean;
  emptyText: string;
  audience: ReactNode;
  search: ReactNode;
  scan?: ReactNode;
  onUpload: () => void;
  onDownload: () => void;
  /** False until every language is loaded; the file would lack those cards. */
  canDownload: boolean;
  children: ReactNode[];
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionHeading count={count}>{title}</SectionHeading>
        {search}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {audience}
        <div className="flex flex-wrap gap-2">
          {scan}
          <Button variant="outline" size="sm" disabled={isFree} onClick={onUpload}>
            <UploadIcon />
            {m.stores_import_open()}
          </Button>
          <Button variant="outline" size="sm" disabled={!canDownload} onClick={onDownload}>
            <DownloadIcon />
            {children.length === 0 ? m.stores_import_template() : m.stores_import_download()}
          </Button>
        </div>
      </div>
      {isFree && (
        <p className="text-muted-foreground text-sm">
          {m.stores_pro_list_note({ count, limit: FREE_LIST_CARDS_MAX })}
        </p>
      )}
      {children.length === 0 ? (
        <EmptyState title={emptyText} />
      ) : (
        <RowList variant="divided">{children}</RowList>
      )}
    </section>
  );
}

function SellingItem({
  slug,
  row,
  spare,
  printing,
  currency,
}: {
  slug: string;
  row: StoreSelling;
  /** Copies of the printing the store can still add. */
  spare: number;
  printing: Printing | undefined;
  currency: StoreCurrency;
}) {
  const sell = useSellCard();
  const stop = useStopSelling();
  const setPrice = useSetSellingPrice();
  const [savingPrice, setSavingPrice] = useState<{ cents: number | null } | null>(null);
  const conditions = useConditionList();
  const { copyIds, condition, priceCents, printingId } = row;
  const quantity = copyIds.length;
  // Leaving the price field for a button saves the price first, so the click still has to count.
  const latestPrice = savingPrice === null ? priceCents : savingPrice.cents;

  function changeQuantity(next: number) {
    if (next > quantity) {
      sell.mutate({
        slug,
        printingId,
        condition,
        priceCents: latestPrice,
        quantity: next - quantity,
      });
    } else if (next < quantity) {
      stop.mutate({ slug, copyIds: copyIds.slice(next) });
    }
  }

  function changePrice(cents: number | null) {
    setSavingPrice({ cents });
    setPrice.mutate(
      { slug, copyIds, priceCents: cents },
      { onSettled: () => setSavingPrice(null) },
    );
  }

  return (
    <CardRow
      name={printing && legendDisplayName(printing.card)}
      thumbnail={printing && <PrintingThumbnail printing={printing} className="h-10" />}
      detail={printing && <ImportPrintingLabel printing={printing} />}
      facts={[
        conditions.find((option) => option.slug === condition)?.label,
        m.stores_cards_listed_since({ day: formatDay(row.listedAt) }),
      ]}
      quantity={quantity}
      maxQuantity={quantity + spare}
      priceCents={priceCents}
      currency={currency}
      isBusy={sell.isPending || stop.isPending}
      priceKey={failureKey(setPrice)}
      onQuantity={changeQuantity}
      onPrice={changePrice}
      onRemove={() => stop.mutate({ slug, copyIds })}
    />
  );
}

function BuyingItem({
  slug,
  row,
  room,
  printing,
  currency,
}: {
  slug: string;
  row: StoreBuying;
  /** Cards the list can still take. */
  room: number;
  printing: Printing | undefined;
  currency: StoreCurrency;
}) {
  const setQuantity = useUpdateBuying();
  const setPrice = useUpdateBuying();
  const stop = useStopBuying();
  const { id, cardId, printingId, quantity, priceCents } = row;

  return (
    <CardRow
      name={printing && legendDisplayName(printing.card)}
      thumbnail={
        printingId === null ? (
          <PreferredPrintingThumbnail cardId={cardId} className="h-10" />
        ) : (
          printing && <PrintingThumbnail printing={printing} className="h-10" />
        )
      }
      detail={
        printingId === null
          ? m.stores_cards_version_any()
          : printing && <ImportPrintingLabel printing={printing} />
      }
      facts={[]}
      quantity={quantity}
      maxQuantity={Math.min(STORE_CARD_QUANTITY_MAX, quantity + room)}
      priceCents={priceCents}
      currency={currency}
      isBusy={setQuantity.isPending || stop.isPending}
      priceKey={failureKey(setPrice)}
      onQuantity={(next) => setQuantity.mutate({ slug, id, quantity: next })}
      onPrice={(cents) => setPrice.mutate({ slug, id, priceCents: cents })}
      onRemove={() => stop.mutate({ slug, id })}
    />
  );
}

/** Changes with each failed save, which puts the saved price back in the field. */
function failureKey(save: { isError: boolean; submittedAt: number }): number {
  return save.isError ? save.submittedAt : 0;
}

function CardRow({
  name = "",
  thumbnail,
  detail,
  facts,
  quantity,
  maxQuantity,
  priceCents,
  currency,
  isBusy,
  priceKey,
  onQuantity,
  onPrice,
  onRemove,
}: {
  name?: string;
  thumbnail: ReactNode;
  detail: ReactNode;
  facts: (string | undefined)[];
  quantity: number;
  maxQuantity: number;
  priceCents: number | null;
  currency: StoreCurrency;
  isBusy: boolean;
  priceKey: number;
  onQuantity: (quantity: number) => void;
  onPrice: (cents: number | null) => void;
  onRemove: () => void;
}) {
  const extra = facts.filter((fact) => fact !== undefined).join(" · ");
  return (
    <RowListItem className="flex-wrap justify-between gap-x-6 gap-y-3">
      <span className="flex min-w-0 items-center gap-3">
        {thumbnail}
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">{name}</span>
          <span className="text-muted-foreground text-sm">{detail}</span>
          {extra !== "" && <span className="text-muted-foreground text-sm">{extra}</span>}
        </span>
      </span>
      <span className="flex items-center gap-3">
        <QuantityStepper
          value={quantity}
          max={maxQuantity}
          disabled={isBusy}
          onValueChange={onQuantity}
        />
        <PriceField
          key={`${priceCents}-${priceKey}`}
          label={m.stores_cards_price_for({ card: name, currency })}
          priceCents={priceCents}
          currency={currency}
          onCommit={onPrice}
        />
        <Button
          variant="ghost"
          size="icon"
          disabled={isBusy}
          aria-label={m.stores_cards_remove({ card: name })}
          onClick={onRemove}
        >
          <Trash2Icon />
        </Button>
      </span>
    </RowListItem>
  );
}

function PriceField({
  label,
  priceCents,
  currency,
  onCommit,
}: {
  label: string;
  priceCents: number | null;
  currency: StoreCurrency;
  onCommit: (cents: number | null) => void;
}) {
  const [text, setText] = useState(priceInputText(priceCents));
  const cents = parsePriceInput(text);

  function commit() {
    if (cents !== undefined && cents !== priceCents) {
      onCommit(cents);
    }
  }

  return (
    <span className="flex items-center gap-1.5">
      <Input
        inputMode="decimal"
        className="w-24 text-right tabular-nums"
        aria-label={label}
        aria-invalid={cents === undefined}
        placeholder={m.stores_cards_price_none()}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            commit();
          }
        }}
      />
      <span className="text-muted-foreground text-sm">{currency}</span>
    </span>
  );
}
