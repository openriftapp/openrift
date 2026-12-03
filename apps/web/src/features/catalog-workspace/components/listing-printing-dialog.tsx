import { enumLabel } from "@openrift/shared/enum-label";
import { MARKETPLACE_LINKS } from "@openrift/shared/marketplace";
import { formatPrintingLabel } from "@openrift/shared/printing-label";
import { countNoun } from "@openrift/shared/strings";
import { Link } from "@tanstack/react-router";
import { AlertCircleIcon, LinkIcon } from "lucide-react";
import { Suspense, useState } from "react";

import type { ComboboxPickerOption } from "@/components/combobox-picker";
import { ComboboxPicker } from "@/components/combobox-picker";
import { LanguageChip } from "@/components/language-chip";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { PrintingLabel } from "@/features/admin/components/marketplace-printing-label";
import { ListingPrice } from "@/features/admin/components/marketplace-product-cells";
import { displayedProductLanguage } from "@/features/admin/lib/marketplace-product-entries";
import { listingPriceCents } from "@/features/admin/lib/marketplace-sources";
import { ListingAnyPrintingCombobox } from "@/features/catalog-workspace/components/listing-any-printing-combobox";
import type { CardListingRow } from "@/features/catalog-workspace/lib/card-listing-rows";
import type { MatchTier } from "@/features/catalog-workspace/lib/listing-printing-match";
import {
  listingHighlight,
  rankListingPrintings,
} from "@/features/catalog-workspace/lib/listing-printing-match";
import { useEnumOrders } from "@/hooks/use-enums";

const TIER_LABELS: Record<MatchTier, string> = {
  match: "Matches",
  one: "Differs in one attribute",
  two: "Differs in two attributes",
  none: "Differs in every attribute",
};
const TIER_LABEL_MAP = new Map(Object.entries(TIER_LABELS));

const SHOW_MORE = "\u0000show-more";

function MappedTo({ row, printingId }: { row: CardListingRow; printingId: string }) {
  const { labels } = useEnumOrders();
  const mappings = row.printingMappings.get(printingId) ?? [];
  if (mappings.length === 0) {
    return null;
  }
  const variantOf = (mapping: (typeof mappings)[number]) =>
    [
      displayedProductLanguage(row.marketplace, mapping.language),
      enumLabel(labels.finishes, mapping.finish),
    ]
      .filter((part) => part !== null && part !== "")
      .join(" · ");
  const names = [
    ...new Set(
      mappings.map((mapping) =>
        mapping.externalId === row.product.externalId
          ? `this product, ${variantOf(mapping)}`
          : `#${mapping.externalId}`,
      ),
    ),
  ];
  const variants = mappings.map((mapping) => `#${mapping.externalId} · ${variantOf(mapping)}`);
  return (
    <span
      className="text-muted-foreground ml-auto flex min-w-0 items-center gap-1 text-xs"
      title={`Mapped to ${variants.join(", ")}`}
    >
      <LinkIcon className="size-3 shrink-0" />
      <span className="truncate">{names.join(", ")}</span>
    </span>
  );
}

export function ListingPrintingDialog({
  row,
  cardSlug,
  open,
  pending,
  onOpenChange,
  onPick,
}: {
  row: CardListingRow;
  cardSlug: string;
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (printingId: string) => void;
}) {
  const { labels } = useEnumOrders();
  const [anyCard, setAnyCard] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const reset = () => {
    setAnyCard(false);
    setShowAll(false);
    setQuery("");
  };
  const pick = (printingId: string) => {
    reset();
    onPick(printingId);
  };
  const { marketplace, product } = row;
  const assignedIds = new Set(row.assignedPrintings.map((printing) => printing.printingId));
  const highlight = listingHighlight(row);
  const ranked = rankListingPrintings(row.assignablePrintings, highlight);
  const byId = new Map(ranked.map(({ printing }) => [printing.printingId, printing]));
  const hasExact = ranked.some(({ tier }) => tier === "match");
  const hidesNone = !showAll && query === "" && ranked.some(({ tier }) => tier !== "none");
  const shown = hidesNone
    ? ranked.filter(({ printing, tier }) => tier !== "none" || assignedIds.has(printing.printingId))
    : ranked;
  const hiddenCount = ranked.length - shown.length;
  const options: ComboboxPickerOption[] = shown.map(({ printing, tier }) => ({
    value: printing.printingId,
    label: formatPrintingLabel(
      printing.shortCode,
      printing.markerSlugs,
      printing.finish,
      printing.language,
      printing.size,
    ),
    group: tier,
    disabled: assignedIds.has(printing.printingId),
  }));
  if (hiddenCount > 0) {
    options.push({
      value: SHOW_MORE,
      label: `Show ${countNoun(hiddenCount, "more printing", "more printings")}`,
      group: "more",
      onSelect: () => setShowAll(true),
    });
  }
  const language = displayedProductLanguage(marketplace, product.language);
  const hasPrice = listingPriceCents(marketplace, product) !== null;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Map #{product.externalId} to a printing</DialogTitle>
          <DialogDescription render={<div />} className="flex flex-wrap items-center gap-1.5">
            <span className="text-foreground font-medium">
              {MARKETPLACE_LINKS[marketplace].label}
            </span>
            <span aria-hidden>·</span>
            {language !== null && <LanguageChip code={language} />}
            <span>{enumLabel(labels.finishes, product.finish)}</span>
            {product.groupName && (
              <>
                <span aria-hidden>·</span>
                <span>{product.groupName}</span>
              </>
            )}
            {hasPrice && (
              <>
                <span aria-hidden>·</span>
                <ListingPrice marketplace={marketplace} product={product} />
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        {anyCard ? (
          <Suspense fallback={<Skeleton className="h-9" />}>
            <ListingAnyPrintingCombobox
              language={highlight.language ?? null}
              disabled={pending}
              onPick={pick}
            />
          </Suspense>
        ) : row.assignablePrintings.length === 0 ? (
          <Empty>
            <EmptyDescription>No printing of this card carries its language.</EmptyDescription>
          </Empty>
        ) : (
          <>
            {!hasExact && (
              <Alert variant="warning">
                <AlertCircleIcon />
                <AlertDescription>
                  No printing matches every attribute of this listing.{" "}
                  <Link
                    to="/admin/workspace/printings/create"
                    search={{
                      card: cardSlug,
                      language: language ?? undefined,
                      finish: product.finish,
                    }}
                    className="underline underline-offset-3"
                  >
                    Create a printing for it
                  </Link>
                </AlertDescription>
              </Alert>
            )}
            <ComboboxPicker
              trigger="input"
              inline
              aria-label="Printing"
              placeholder="Filter printings…"
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- admin-only dialog, the picker is its only control
              autoFocus
              disabled={pending}
              options={options}
              groupLabels={TIER_LABEL_MAP}
              query={query}
              onQueryChange={(next) => setQuery(next)}
              renderOption={(option) => {
                const printing = byId.get(option.value);
                return printing ? (
                  <span className="flex w-full items-center gap-3">
                    <span className="shrink-0 font-mono">
                      <PrintingLabel
                        printing={printing}
                        highlightFinish={highlight.finish}
                        highlightLanguage={highlight.language}
                        highlightMarkers={highlight.markers}
                        languageChip
                      />
                    </span>
                    <MappedTo row={row} printingId={printing.printingId} />
                  </span>
                ) : (
                  <span className="text-muted-foreground">{option.label}</span>
                );
              }}
              emptyText="No printing matches."
              value={null}
              onChange={(printingId) => {
                if (printingId !== null) {
                  pick(printingId);
                }
              }}
            />
          </>
        )}
        <div>
          <Button variant="link-muted" size="xs" onClick={() => setAnyCard((value) => !value)}>
            {anyCard ? "Back to this card's printings" : "Search printings of all cards"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
