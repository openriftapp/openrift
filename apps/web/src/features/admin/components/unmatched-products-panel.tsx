import { enumLabel } from "@openrift/shared/enum-label";
import { MARKETPLACE_LINKS } from "@openrift/shared/marketplace";
import { marketplaceSkuKey } from "@openrift/shared/marketplace-sku-key";
import { matchesTextQuery } from "@openrift/shared/search-fold";
import type {
  AssignableCardResponse,
  StagedProductResponse,
} from "@openrift/shared/types/api/admin";
import type { Marketplace } from "@openrift/shared/types/pricing";
import { ALL_MARKETPLACES } from "@openrift/shared/types/pricing";
import { useNavigate } from "@tanstack/react-router";
import { BanIcon, EllipsisVerticalIcon, LinkIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { LanguageChip } from "@/components/language-chip";
import { SearchInput } from "@/components/search-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TextCell } from "@/features/admin/components/admin-crud-shared";
import { AdminFilterSelect } from "@/features/admin/components/admin-filters";
import type { AdminCellSlotProps, AdminColumnDef } from "@/features/admin/components/admin-table";
import { AdminTable } from "@/features/admin/components/admin-table";
import { ListingPrice } from "@/features/admin/components/marketplace-product-cells";
import {
  useAssignToCardByMarketplace,
  useIgnoreProductsByMarketplace,
  useIgnoreVariantsByMarketplace,
  useUnifiedMappings,
} from "@/features/admin/hooks/use-unified-mappings";
import { EMPTY_VALUE_TEXT } from "@/features/admin/lib/field-value-text";
import { displayedProductLanguage } from "@/features/admin/lib/marketplace-product-entries";
import { SOURCE_CONFIGS } from "@/features/admin/lib/marketplace-sources";
import { scopeUnmatchedRows } from "@/features/admin/lib/unmatched-scope";
import { CardSearchDropdown } from "@/features/cards/components/card-search-dropdown";
import { useAssignableCardSearch } from "@/features/cards/hooks/use-card-search";
import { useEnumOrders } from "@/hooks/use-enums";
import { runReportedMutation } from "@/lib/run-reported-mutation";

import { ProductLink } from "./price-mappings-utils";

interface UnmatchedRow {
  marketplace: Marketplace;
  product: StagedProductResponse;
}

function rowKey({ marketplace, product }: UnmatchedRow): string {
  return marketplaceSkuKey(marketplace, product.externalId, product.finish, product.language);
}

/** The card-detail route is keyed by `cardSlug`, not the UUID. */
export function buildAssignSuccessNavigation(
  marketplace: Marketplace,
  product: { finish: string; language: string | null },
  card: { cardSlug: string },
) {
  return {
    to: "/admin/cards/$cardSlug" as const,
    params: { cardSlug: card.cardSlug },
    search: {
      focusMarketplace: marketplace,
      focusFinish: product.finish,
      // CM/TCG have no per-language SKU; fall back to empty so the search param
      // is always a string (TanStack Router rejects undefined keys).
      focusLanguage: product.language ?? "",
    },
  };
}

function IdCell({ row }: AdminCellSlotProps<UnmatchedRow>) {
  if (!row) {
    return null;
  }
  return (
    <ProductLink config={SOURCE_CONFIGS[row.marketplace]} externalId={row.product.externalId}>
      #{row.product.externalId}
    </ProductLink>
  );
}

function ProductNameCell({ row }: AdminCellSlotProps<UnmatchedRow>) {
  if (!row) {
    return null;
  }
  return (
    <span className="block max-w-80 truncate font-medium" title={row.product.productName}>
      {row.product.productName}
    </span>
  );
}

function LanguageCell({ row }: AdminCellSlotProps<UnmatchedRow>) {
  if (!row) {
    return null;
  }
  const language = displayedProductLanguage(row.marketplace, row.product.language);
  if (language === null) {
    return <span className="text-muted-foreground">{EMPTY_VALUE_TEXT}</span>;
  }
  return <LanguageChip code={language} />;
}

function FinishCell({ row }: AdminCellSlotProps<UnmatchedRow>) {
  const { labels } = useEnumOrders();
  if (!row) {
    return null;
  }
  return <Badge variant="outline">{enumLabel(labels.finishes, row.product.finish)}</Badge>;
}

function PriceCell({ row }: AdminCellSlotProps<UnmatchedRow>) {
  if (!row) {
    return null;
  }
  return <ListingPrice marketplace={row.marketplace} product={row.product} />;
}

const COLUMNS: AdminColumnDef<UnmatchedRow>[] = [
  { header: "ID", width: "w-20", cell: <IdCell /> },
  { header: "Product", cell: <ProductNameCell /> },
  { header: "Language", width: "w-16", cell: <LanguageCell /> },
  {
    header: "Set",
    cell: (
      <TextCell<UnmatchedRow>
        value={(row) => row.product.groupName}
        truncate
        className="text-muted-foreground max-w-60"
      />
    ),
  },
  { header: "Finish", width: "w-16", cell: <FinishCell /> },
  { header: "Price", width: "w-20", align: "right", cell: <PriceCell /> },
];

function RowActions({
  row,
  assigning,
  isBusy,
  onToggleAssign,
  onIgnoreVariant,
  onIgnoreProduct,
}: AdminCellSlotProps<UnmatchedRow> & {
  assigning: string | null;
  isBusy: (marketplace: Marketplace) => { assign: boolean; ignore: boolean };
  onToggleAssign: (row: UnmatchedRow) => void;
  onIgnoreVariant: (row: UnmatchedRow) => void;
  onIgnoreProduct: (row: UnmatchedRow) => void;
}) {
  if (!row) {
    return null;
  }
  const open = assigning === rowKey(row);
  const busy = isBusy(row.marketplace);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={busy.assign}
        onClick={() => onToggleAssign(row)}
        title="Assign this product to a card"
      >
        {open ? <XIcon /> : <LinkIcon />}
        {open ? "Cancel" : "Assign"}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon" title="More actions">
              <EllipsisVerticalIcon className="size-4" />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={busy.ignore}
            onClick={() => onIgnoreProduct(row)}
            title="Ignore every SKU of this upstream product"
          >
            <BanIcon className="size-3.5" />
            Ignore entire product
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={busy.ignore}
            onClick={() => onIgnoreVariant(row)}
            title="Ignore this specific finish/language SKU"
          >
            <BanIcon className="size-3.5" />
            Ignore variant
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function AssignCardSearch({
  allCards,
  disabled,
  onAssign,
}: {
  allCards: AssignableCardResponse[];
  disabled: boolean;
  onAssign: (card: { cardId: string; cardSlug: string }) => void;
}) {
  const [query, setQuery] = useState("");
  const results = useAssignableCardSearch(allCards, query);
  return (
    <div className="max-w-md">
      <CardSearchDropdown
        results={results}
        onSearch={setQuery}
        onSelect={(cardId) => {
          // The card-detail route is keyed by slug, not id.
          const card = allCards.find((c) => c.cardId === cardId);
          if (card) {
            onAssign({ cardId: card.cardId, cardSlug: card.cardSlug });
          }
        }}
        disabled={disabled}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- admin-only UI, autofocus is intentional
        autoFocus
      />
    </div>
  );
}

export function UnmatchedProductsPanel({ setSlug }: { setSlug?: string }) {
  const navigate = useNavigate();
  const { data } = useUnifiedMappings();

  const [marketplaceFilter, setMarketplaceFilter] = useState<"all" | Marketplace>("all");
  const [finishFilter, setFinishFilter] = useState<"all" | string>("all");
  const [languageFilter, setLanguageFilter] = useState<"all" | string>("all");
  const [search, setSearch] = useState("");
  const [assigning, setAssigning] = useState<string | null>(null);

  const { rows: allRows } = scopeUnmatchedRows(data.unmatchedProducts, setSlug);
  const allCards = data.allCards as AssignableCardResponse[];

  const availableFinishes = [...new Set(allRows.map((row) => row.product.finish))].toSorted();
  const availableLanguages = [
    ...new Set(allRows.map((row) => row.product.language).filter((l): l is string => l !== null)),
  ].toSorted();

  const filtered = allRows.filter((row) => {
    if (marketplaceFilter !== "all" && row.marketplace !== marketplaceFilter) {
      return false;
    }
    if (finishFilter !== "all" && row.product.finish !== finishFilter) {
      return false;
    }
    if (languageFilter !== "all" && row.product.language !== languageFilter) {
      return false;
    }
    if (!matchesTextQuery(search, [row.product.productName])) {
      return false;
    }
    return true;
  });

  // Matches the row order of the per-card marketplace table.
  const sortedRows = [...filtered].sort(
    (a, b) =>
      ALL_MARKETPLACES.indexOf(a.marketplace) - ALL_MARKETPLACES.indexOf(b.marketplace) ||
      a.product.productName.localeCompare(b.product.productName) ||
      b.product.finish.localeCompare(a.product.finish) ||
      (a.product.language ?? "").localeCompare(b.product.language ?? "") ||
      a.product.externalId - b.product.externalId,
  );

  const assigns = useAssignToCardByMarketplace();
  const ignoreVariants = useIgnoreVariantsByMarketplace();
  const ignoreProducts = useIgnoreProductsByMarketplace();

  async function handleAssignToCard(
    { marketplace, product }: UnmatchedRow,
    card: { cardId: string; cardSlug: string },
  ) {
    setAssigning(null);
    const input = {
      externalId: product.externalId,
      finish: product.finish,
      language: product.language,
      cardId: card.cardId,
    };
    if (await runReportedMutation(() => assigns[marketplace].mutateAsync(input))) {
      void navigate(buildAssignSuccessNavigation(marketplace, product, card));
    }
  }

  const emptyText =
    allRows.length > 0
      ? "No matches for the current filters."
      : setSlug
        ? "No unmatched products in this set."
        : "No unmatched products.";

  return (
    <AdminTable
      columns={COLUMNS}
      data={sortedRows}
      getRowKey={rowKey}
      emptyText={emptyText}
      toolbar={
        <FilterBar
          marketplaceFilter={marketplaceFilter}
          onMarketplaceChange={setMarketplaceFilter}
          finishFilter={finishFilter}
          onFinishChange={setFinishFilter}
          availableFinishes={availableFinishes}
          languageFilter={languageFilter}
          onLanguageChange={setLanguageFilter}
          availableLanguages={availableLanguages}
          search={search}
          onSearchChange={setSearch}
          totalCount={allRows.length}
          filteredCount={filtered.length}
        />
      }
      groupBy={{
        key: (row) => row.marketplace,
        label: (marketplace) => SOURCE_CONFIGS[marketplace as Marketplace].displayName,
      }}
      renderExpanded={(row) =>
        assigning === rowKey(row) ? (
          <AssignCardSearch
            allCards={allCards}
            disabled={assigns[row.marketplace].isPending}
            onAssign={(card) => void handleAssignToCard(row, card)}
          />
        ) : null
      }
      actions={
        <RowActions
          assigning={assigning}
          isBusy={(marketplace) => ({
            assign: assigns[marketplace].isPending,
            ignore: ignoreVariants[marketplace].isPending || ignoreProducts[marketplace].isPending,
          })}
          onToggleAssign={(row) => {
            const key = rowKey(row);
            setAssigning((current) => (current === key ? null : key));
          }}
          onIgnoreVariant={({ marketplace, product }) =>
            ignoreVariants[marketplace].mutate([
              {
                externalId: product.externalId,
                finish: product.finish,
                language: product.language,
              },
            ])
          }
          onIgnoreProduct={({ marketplace, product }) =>
            ignoreProducts[marketplace].mutate([{ externalId: product.externalId }])
          }
        />
      }
    />
  );
}

function FilterBar({
  marketplaceFilter,
  onMarketplaceChange,
  finishFilter,
  onFinishChange,
  availableFinishes,
  languageFilter,
  onLanguageChange,
  availableLanguages,
  search,
  onSearchChange,
  totalCount,
  filteredCount,
}: {
  marketplaceFilter: "all" | Marketplace;
  onMarketplaceChange: (value: "all" | Marketplace) => void;
  finishFilter: "all" | string;
  onFinishChange: (value: "all" | string) => void;
  availableFinishes: string[];
  languageFilter: "all" | string;
  onLanguageChange: (value: "all" | string) => void;
  availableLanguages: string[];
  search: string;
  onSearchChange: (value: string) => void;
  totalCount: number;
  filteredCount: number;
}) {
  const { labels } = useEnumOrders();
  const marketplaceItems: { value: "all" | Marketplace; label: string }[] = [
    { value: "all", label: "All marketplaces" },
    ...(Object.keys(MARKETPLACE_LINKS) as Marketplace[]).map((value) => ({
      value,
      label: MARKETPLACE_LINKS[value].label,
    })),
  ];
  const finishItems = [
    { value: "all", label: "All finishes" },
    ...availableFinishes.map((finish) => ({
      value: finish,
      label: enumLabel(labels.finishes, finish),
    })),
  ];
  const languageItems = [
    { value: "all", label: "All languages" },
    ...availableLanguages.map((lang) => ({ value: lang, label: lang })),
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <AdminFilterSelect
        options={marketplaceItems}
        value={marketplaceFilter}
        onChange={onMarketplaceChange}
        label="Filter by marketplace"
        className="w-44"
      />

      <AdminFilterSelect
        options={finishItems}
        value={finishFilter}
        onChange={onFinishChange}
        label="Filter by finish"
        className="w-36"
      />

      <AdminFilterSelect
        options={languageItems}
        value={languageFilter}
        onChange={onLanguageChange}
        label="Filter by language"
        className="w-36"
      />

      <SearchInput
        placeholder="Search product name…"
        value={search}
        onValueChange={onSearchChange}
        className="w-64"
      />

      <span className="text-muted-foreground ml-auto text-xs">
        {filteredCount === totalCount
          ? `${totalCount} unmatched`
          : `${filteredCount} of ${totalCount} unmatched`}
      </span>
    </div>
  );
}
