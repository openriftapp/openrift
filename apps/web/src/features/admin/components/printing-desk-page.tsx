import type { DeskPrintingRow } from "@openrift/shared/contracts/admin/printing-desk";
import type { LabelMap } from "@openrift/shared/enum-label";
import { enumLabel, labelMap } from "@openrift/shared/enum-label";
import { formatDay } from "@openrift/shared/format-date";
import { pluralize } from "@openrift/shared/strings";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon, DownloadIcon, PlusIcon, Share2Icon } from "lucide-react";
import { useId, useState } from "react";

import { LanguageChip } from "@/components/language-chip";
import {
  PageDescription,
  PageTopBarButton,
  PageTopBarPrimaryButton,
} from "@/components/layout/page-top-bar";
import { SearchInput } from "@/components/search-input";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CardList } from "@/components/ui/card-list";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminCardThumb } from "@/features/admin/components/admin-card-thumb";
import { AdminFilterSelect } from "@/features/admin/components/admin-filters";
import { AdminInstant } from "@/features/admin/components/admin-instant";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { RowSelectCheckbox } from "@/features/admin/components/admin-row-select";
import { PrintingDeskCardSearchDialog } from "@/features/admin/components/printing-desk-card-search";
import { DeskSegmented, DeskStatusBadge } from "@/features/admin/components/printing-desk-shared";
import { useIsAdmin } from "@/features/admin/hooks/use-admin";
import { useDistributionChannels } from "@/features/admin/hooks/use-distribution-channels";
import { useMarkers } from "@/features/admin/hooks/use-markers";
import { useDeskPrintings } from "@/features/admin/hooks/use-printing-desk";
import { useRowSelection } from "@/features/admin/hooks/use-row-selection";
import { deskPrintingCodes, deskPrintingName } from "@/features/admin/lib/desk-face-options";
import {
  buildPrintingDeskCsv,
  printingDeskCsvFilename,
} from "@/features/admin/lib/printing-desk-csv";
import type { DeskSort, DeskStatusFilter } from "@/features/admin/lib/printing-desk-filter";
import {
  filterDeskPrintings,
  imageCountText,
  sortDeskPrintings,
} from "@/features/admin/lib/printing-desk-filter";
import type { DeskListMode } from "@/features/admin/lib/printing-desk-queries";
import { encodePostSlides } from "@/features/admin/lib/printing-post-slides";
import { selectionSummary, splitSelection } from "@/features/admin/lib/selection-summary";
import { deskSelectionStore } from "@/features/admin/stores/row-selection-store";
import { buildChannelBreadcrumbsBySlug } from "@/features/cards/lib/channel-breadcrumbs";
import { useEnumOrders } from "@/hooks/use-enums";
import { downloadCsv } from "@/lib/download";
import { getSiteUrl } from "@/lib/site-config";

const MODE_OPTIONS = [
  { value: "mine", label: "Added by you" },
  { value: "all", label: "All promos" },
] as const satisfies readonly { value: DeskListMode; label: string }[];

const STATUS_OPTIONS = [
  { value: "any", label: "Any status" },
  { value: "announced", label: "Announced" },
  { value: "released", label: "Released" },
] as const satisfies readonly { value: DeskStatusFilter; label: string }[];

const SORT_OPTIONS = [
  { value: "code", label: "By code" },
  { value: "card", label: "By card name" },
  { value: "updated", label: "Last updated" },
  { value: "release", label: "Available from" },
] as const satisfies readonly { value: DeskSort; label: string }[];

function todayDay(): string {
  return formatDay(new Date());
}

export function PrintingDeskPage() {
  const { data: isAdmin } = useIsAdmin();
  const [modeOverride, setModeOverride] = useState<DeskListMode | null>(null);
  const mode = modeOverride ?? (isAdmin ? "all" : "mine");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<DeskStatusFilter>("any");
  const [sort, setSort] = useState<DeskSort>("code");
  const [searchOpen, setSearchOpen] = useState(false);
  const selection = useRowSelection(deskSelectionStore, useId());

  const { data, isPending } = useDeskPrintings(mode);
  const { data: channelData } = useDistributionChannels();
  const { data: markerData } = useMarkers();
  const { labels } = useEnumOrders();

  const channelPaths = buildChannelBreadcrumbsBySlug(channelData.distributionChannels);
  const channelLabels = labelMap([...channelPaths].map(([slug, label]) => ({ slug, label })));
  const markerLabels = labelMap(markerData.markers);
  const rows = sortDeskPrintings(
    filterDeskPrintings(data?.printings ?? [], { query, status }),
    sort,
  );

  const split = splitSelection(
    data?.printings ?? [],
    rows,
    (row) => row.printingId,
    selection.selected,
  );
  const selectedRows = split.selected;
  const postSlides = selectedRows.flatMap((row) =>
    row.activeImageFileId === null
      ? []
      : [{ printingId: row.printingId, imageFileId: row.activeImageFileId }],
  );
  const withoutImage = selectedRows.length - postSlides.length;

  function handleExport() {
    const csv = buildPrintingDeskCsv(rows, { channelPaths, siteUrl: getSiteUrl() });
    downloadCsv(csv, printingDeskCsvFilename(mode, todayDay()));
  }

  return (
    <div className="space-y-4">
      <AdminPageTopBar
        title="Your printings"
        actions={
          <>
            <PageTopBarButton onClick={handleExport} disabled={rows.length === 0}>
              <DownloadIcon />
              Export CSV
            </PageTopBarButton>
            <PageTopBarPrimaryButton onClick={() => setSearchOpen(true)}>
              <PlusIcon />
              New printing
            </PageTopBarPrimaryButton>
          </>
        }
      />

      <PageDescription>
        Every promo printing you added or edited. Open a row to edit it and add images, or tick a
        few and make one post out of them.
      </PageDescription>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={query}
          onValueChange={setQuery}
          placeholder="Card name or code…"
          aria-label="Filter by card name or code"
          className="min-w-48 flex-1 sm:max-w-72"
        />

        <DeskSegmented
          ariaLabel="Which printings to show"
          value={mode}
          onChange={setModeOverride}
          options={MODE_OPTIONS}
        />

        <AdminFilterSelect
          options={STATUS_OPTIONS}
          value={status}
          onChange={setStatus}
          label="Status"
          className="w-36"
        />

        <AdminFilterSelect
          options={SORT_OPTIONS}
          value={sort}
          onChange={setSort}
          label="Sort"
          className="w-44"
        />

        {selectedRows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-sm">
              {selectionSummary(selectedRows.length, split.hiddenCount)}
            </span>
            {postSlides.length === 0 ? (
              <Button variant="outline" size="sm" disabled>
                <Share2Icon />
                Make a post
              </Button>
            ) : (
              <Link
                to="/admin/workspace/printings/post"
                search={{ slides: encodePostSlides(postSlides) }}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Share2Icon />
                Make a post
              </Link>
            )}
            {withoutImage > 0 && (
              <span className="text-muted-foreground text-xs">
                {withoutImage === 1
                  ? "1 without an image was left out"
                  : `${withoutImage} without an image were left out`}
              </span>
            )}
          </div>
        )}

        <span className="text-muted-foreground ml-auto text-sm">
          {rows.length} {pluralize(rows.length, "printing")}
        </span>
      </div>

      {isPending && !data ? (
        <Skeleton className="h-64 w-full" />
      ) : rows.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PlusIcon />
            </EmptyMedia>
            <EmptyTitle>Nothing here yet</EmptyTitle>
            <EmptyDescription>
              {data?.printings.length === 0
                ? "Start with “New printing” and pick the card the promo belongs to."
                : "No printing matches the filter. Widen it to see the rest."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <CardList>
          {rows.map((row) => (
            <DeskPrintingListRow
              key={row.printingId}
              row={row}
              channelPath={row.distributionChannelSlugs
                .map((slug) => enumLabel(channelLabels, slug))
                .join(", ")}
              markerLabels={markerLabels}
              finishLabel={enumLabel(labels.finishes, row.finish)}
              selectionScope={selection.scope}
            />
          ))}
        </CardList>
      )}

      <PrintingDeskCardSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}

function DeskPrintingListRow({
  row,
  channelPath,
  markerLabels,
  finishLabel,
  selectionScope,
}: {
  row: DeskPrintingRow;
  channelPath: string;
  markerLabels: LabelMap;
  finishLabel: string;
  selectionScope: string;
}) {
  return (
    <li className="hover:bg-muted/50 has-[a:focus-visible]:ring-ring/50 relative flex items-center gap-3 rounded-md px-2 py-2 has-[a:focus-visible]:ring-2">
      {/* Above the row link's inset-0 overlay, or the tick would open the printing. */}
      <RowSelectCheckbox
        store={deskSelectionStore}
        scope={selectionScope}
        rowKey={row.printingId}
        label={`Select ${row.cardName}`}
        className="relative z-10"
      />

      <AdminCardThumb
        url={row.activeImageUrl}
        cardType={row.cardType}
        rarity={row.rarity}
        alt={row.cardName}
        className="h-12"
      />

      <div className="min-w-0 flex-1">
        {/* The ::after resolves against the row, the only positioned ancestor. */}
        <Link
          to="/admin/printings/$printingId"
          params={{ printingId: row.printingId }}
          className="block truncate rounded-md font-medium outline-none after:absolute after:inset-0"
        >
          {deskPrintingName(row)}
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          {row.markerSlugs.map((slug) => (
            <Badge key={slug} variant="subtle">
              {enumLabel(markerLabels, slug)}
            </Badge>
          ))}
        </div>
      </div>

      <span className="hidden w-40 shrink-0 truncate font-mono text-sm sm:block">
        {deskPrintingCodes(row)}
      </span>
      <span className="text-muted-foreground hidden w-28 shrink-0 truncate text-sm lg:block">
        {finishLabel}
      </span>
      <span className="hidden w-12 shrink-0 lg:block">
        <LanguageChip code={row.language} />
      </span>
      <span className="text-muted-foreground hidden w-72 shrink-0 truncate text-sm xl:block">
        {channelPath}
      </span>

      <DeskStatusBadge row={row} />

      <span className="text-muted-foreground hidden w-20 shrink-0 text-right text-sm md:block">
        {imageCountText(row.imageCount)}
      </span>
      <AdminInstant
        at={row.updatedAt}
        relative
        className="text-muted-foreground hidden w-24 shrink-0 text-right text-sm lg:block"
      />

      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" />
    </li>
  );
}
