import type {
  ReviewCard,
  WorkspaceRecordRow,
} from "@openrift/shared/contracts/admin/catalog-workspace";
import type { LabelMap } from "@openrift/shared/enum-label";
import { enumLabel, labelMap } from "@openrift/shared/enum-label";
import { formatPrintingCode } from "@openrift/shared/printing-code";
import { countNoun } from "@openrift/shared/strings";
import type { CandidateCardSummaryResponse } from "@openrift/shared/types/api/admin";
import { WellKnown } from "@openrift/shared/well-known";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useRef } from "react";

import { LanguageChip } from "@/components/language-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { AdminCardThumb } from "@/features/admin/components/admin-card-thumb";
import { InstantCell } from "@/features/admin/components/admin-crud-shared";
import { AdminTable } from "@/features/admin/components/admin-table";
import type { AdminCellSlotProps, AdminColumnDef } from "@/features/admin/components/admin-table";
import { DeskStatusBadge } from "@/features/admin/components/printing-desk-shared";
import { useMarkers } from "@/features/admin/hooks/use-markers";
import type { ServerSort } from "@/features/admin/lib/admin-table-types";
import { EMPTY_VALUE_TEXT } from "@/features/admin/lib/field-value-text";
import { imageCountText } from "@/features/admin/lib/printing-desk-filter";
import { useSets } from "@/features/cards/hooks/use-sets";
import { CardThumb } from "@/features/catalog-workspace/components/record/record-thumb";
import { useValueLabels } from "@/features/catalog-workspace/hooks/use-value-labels";
import type { WorkspaceRecordsResult } from "@/features/catalog-workspace/hooks/use-workspace-records";
import { cardPrintingCount } from "@/features/catalog-workspace/lib/card-record-summaries";
import type { DeskRow, WorkspaceTarget } from "@/features/catalog-workspace/lib/owner-items";
import {
  cardSummaryKey,
  cardSummaryTarget,
  deskEntry,
  recordEntry,
  sortCardsByCatalogOrder,
} from "@/features/catalog-workspace/lib/owner-items";
import {
  pendingCount,
  pendingSummary,
  reviewCardsByKey,
  reviewCardsQueryOptions,
  summaryReviewKey,
} from "@/features/catalog-workspace/lib/review-cards";
import { useEnumOrders, useLanguageList } from "@/hooks/use-enums";
import { useScopeEffect } from "@/hooks/use-scope-effect";
import { formatCount } from "@/lib/format";

const ROW_HEIGHT = 57;

const NO_REVIEW_CARDS: readonly ReviewCard[] = [];
const STACKED_ROW_HEIGHT = 88;

const relativeRow = () => "relative";

function TargetLink({
  target,
  className,
  children,
}: {
  target: WorkspaceTarget;
  className: string;
  children: ReactNode;
}) {
  switch (target.kind) {
    case "card": {
      return (
        <Link
          to="/admin/workspace/cards/$cardSlug"
          params={{ cardSlug: target.cardSlug }}
          className={className}
          search
        >
          {children}
        </Link>
      );
    }
    case "card-new": {
      return (
        <Link
          to="/admin/workspace/cards/new/$name"
          params={{ name: target.name }}
          className={className}
          search
        >
          {children}
        </Link>
      );
    }
    case "face": {
      return (
        <Link
          to="/admin/workspace/faces/$cardSlug/$faceId"
          params={{ cardSlug: target.cardSlug, faceId: target.faceId }}
          className={className}
          search
        >
          {children}
        </Link>
      );
    }
    case "printing": {
      return (
        <Link
          to="/admin/workspace/printings/$printingId"
          params={{ printingId: target.printingId }}
          className={className}
          search
        >
          {children}
        </Link>
      );
    }
  }
}

function NameLink({ target, children }: { target: WorkspaceTarget | null; children: string }) {
  if (target === null) {
    return <span className="font-medium">{children}</span>;
  }
  return (
    <TargetLink
      target={target}
      className="font-medium after:absolute after:inset-0 hover:underline"
    >
      {children}
    </TargetLink>
  );
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground text-sm">{children}</span>;
}

function MarkerBadges({ markers, labels }: { markers: readonly string[]; labels?: LabelMap }) {
  if (markers.length === 0) {
    return null;
  }
  return (
    <span className="flex flex-wrap gap-1">
      {markers.map((marker) => (
        <Badge key={marker} variant="neutral">
          {labels ? enumLabel(labels, marker) : marker}
        </Badge>
      ))}
    </span>
  );
}

function CardNameCell({ row }: AdminCellSlotProps<CandidateCardSummaryResponse>) {
  if (!row) {
    return null;
  }
  return (
    <span className="flex items-center gap-2">
      <CardThumb cardSlug={row.cardSlug} />
      <NameLink target={cardSummaryTarget(row)}>{row.name}</NameLink>
    </span>
  );
}

function firstSetOf(
  row: CandidateCardSummaryResponse,
  sets: readonly { slug: string; name: string }[],
): { index: number; slug: string; name: string } | null {
  const slugs = new Set(row.setSlugs.map((slug) => slug.toLowerCase()));
  const index = sets.findIndex((set) => slugs.has(set.slug.toLowerCase()));
  const set = sets[index];
  return set === undefined ? null : { index, slug: set.slug, name: set.name };
}

function CardSetCell({ row }: AdminCellSlotProps<CandidateCardSummaryResponse>) {
  const { data } = useSets();
  if (!row || row.setSlugs.length === 0) {
    return null;
  }
  const first = firstSetOf(row, data.sets);
  return <Muted>{first === null ? row.setSlugs.at(0) : `${first.slug} · ${first.name}`}</Muted>;
}

function CardPrintingsCell({ row }: AdminCellSlotProps<CandidateCardSummaryResponse>) {
  if (!row) {
    return null;
  }
  const count = cardPrintingCount(row);
  return <Muted>{row.cardSlug === null ? `+${count}` : count}</Muted>;
}

function CardPendingCell({
  row,
  reviewByKey,
}: AdminCellSlotProps<CandidateCardSummaryResponse> & {
  reviewByKey?: ReadonlyMap<string, ReviewCard>;
}) {
  if (!row) {
    return null;
  }
  const review = reviewByKey?.get(summaryReviewKey(row));
  const summary = review === undefined ? "" : pendingSummary(review);
  if (review === undefined || summary === "") {
    return <Muted>{EMPTY_VALUE_TEXT}</Muted>;
  }
  return (
    <span className="flex min-w-0 items-center gap-1.5 max-md:flex-wrap">
      {review.hasContribution && <Badge variant="success">Contribution</Badge>}
      <span className="text-muted-foreground min-w-0 text-sm md:truncate" title={summary}>
        {summary}
      </span>
    </span>
  );
}

function PrintingNameCell({ row }: AdminCellSlotProps<WorkspaceRecordRow>) {
  if (!row) {
    return null;
  }
  const other = row.pairedFace ?? null;
  return (
    <span className="flex items-center gap-2">
      <span className="flex shrink-0 gap-0.5">
        <AdminCardThumb
          url={row.imageUrl}
          cardType={row.cardType}
          rarity={row.rarity}
          className="w-7"
        />
        {other && (
          <AdminCardThumb
            url={other.imageUrl}
            cardType={other.cardType}
            rarity={row.rarity}
            className="w-7"
          />
        )}
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <NameLink target={recordEntry("printing", row).target}>
          {other ? `${row.cardName} // ${other.cardName}` : row.cardName}
        </NameLink>
        <MarkerBadges markers={row.markers ?? []} />
        {row.channelLabel && <Muted>{row.channelLabel}</Muted>}
        {row.pendingFields !== undefined && row.pendingFields > 0 && (
          <Badge variant="warning">{countNoun(row.pendingFields, "suggestion")}</Badge>
        )}
      </span>
    </span>
  );
}

function PrintingCodesCell({ row }: AdminCellSlotProps<WorkspaceRecordRow>) {
  if (!row) {
    return null;
  }
  return (
    <span className="font-mono text-sm">
      {row.publicCode === undefined ? row.shortCode : formatPrintingCode(row.publicCode)}
    </span>
  );
}

function LanguageCell({ row }: AdminCellSlotProps<{ language: string }>) {
  return row ? <LanguageChip code={row.language} /> : null;
}

function FinishCell({
  row,
  finishLabels,
}: AdminCellSlotProps<{ finish: string }> & { finishLabels?: LabelMap }) {
  if (!row) {
    return null;
  }
  return <span>{finishLabels ? enumLabel(finishLabels, row.finish) : row.finish}</span>;
}

function FaceNameCell({
  row,
  artVariantLabels,
}: AdminCellSlotProps<WorkspaceRecordRow> & { artVariantLabels?: LabelMap }) {
  if (!row) {
    return null;
  }
  return (
    <span className="flex items-center gap-2">
      <AdminCardThumb
        url={row.imageUrl}
        cardType={row.cardType}
        rarity={row.rarity}
        className="w-7"
      />
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <NameLink target={recordEntry("face", row).target}>{row.cardName}</NameLink>
        {row.artVariant && row.artVariant !== WellKnown.artVariant.NORMAL && artVariantLabels && (
          <Muted>{enumLabel(artVariantLabels, row.artVariant)}</Muted>
        )}
      </span>
    </span>
  );
}

function FaceCodeCell({ row }: AdminCellSlotProps<WorkspaceRecordRow>) {
  return <span className="font-mono text-sm">{row?.shortCode ?? ""}</span>;
}

function FaceStatusCell({ row }: AdminCellSlotProps<WorkspaceRecordRow>) {
  if (!row) {
    return null;
  }
  return (
    <span className="flex flex-wrap gap-1">
      {row.pendingImages !== undefined && row.pendingImages > 0 && (
        <Badge variant="warning">
          {row.pendingImages === 1 ? "New image" : `${row.pendingImages} new images`}
        </Badge>
      )}
      {row.pendingFields !== undefined && row.pendingFields > 0 && (
        <Badge variant="warning">{countNoun(row.pendingFields, "suggestion")}</Badge>
      )}
      {row.imageState === "substitute" && <Badge variant="destructive">Substitute image</Badge>}
      {(row.imageState === "none" || (row.imageState === undefined && row.imageUrl === null)) && (
        <Badge variant="warning">No image</Badge>
      )}
      {row.artist === null && <Badge variant="neutral">No artist</Badge>}
      {row.printingCount !== undefined && row.printingCount > 1 && (
        <Badge variant="neutral">On {row.printingCount} printings</Badge>
      )}
    </span>
  );
}

function DeskNameCell({
  row,
  markerLabels,
}: AdminCellSlotProps<DeskRow> & { markerLabels?: LabelMap }) {
  if (!row) {
    return null;
  }
  const entry = deskEntry(row);
  return (
    <span className="flex items-center gap-2">
      <AdminCardThumb
        url={row.activeImageUrl}
        cardType={row.cardType}
        rarity={row.rarity}
        className="w-7"
      />
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <NameLink target={entry.target}>{entry.title}</NameLink>
        <MarkerBadges markers={row.markerSlugs} labels={markerLabels} />
      </span>
    </span>
  );
}

function DeskCodesCell({ row }: AdminCellSlotProps<DeskRow>) {
  return <span className="font-mono text-sm">{row ? deskEntry(row).code : ""}</span>;
}

function DeskChannelCell({ row, channels }: AdminCellSlotProps<DeskRow> & { channels?: LabelMap }) {
  if (!row) {
    return null;
  }
  return (
    <Muted>
      {row.distributionChannelSlugs
        .map((slug) => (channels === undefined ? slug : enumLabel(channels, slug)))
        .join(", ")}
    </Muted>
  );
}

function DeskStatusCell({ row }: AdminCellSlotProps<DeskRow>) {
  return row ? <DeskStatusBadge row={row} /> : null;
}

function DeskImagesCell({ row }: AdminCellSlotProps<DeskRow>) {
  return row ? <Muted>{imageCountText(row.imageCount)}</Muted> : null;
}

export function summaryText(
  shown: number,
  total: number | null,
  noun: string,
  hasMore: boolean,
): string {
  return hasMore && total !== null
    ? `${formatCount(shown)} of ${formatCount(total)} ${noun} loaded`
    : `${formatCount(shown)} ${noun}`;
}

const LOAD_MORE_MARGIN = "800px";

function LoadMoreFooter({
  hasMore,
  isLoadingMore,
  loadMore,
}: {
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  useScopeEffect(hasMore && !isLoadingMore, (armed) => {
    const sentinel = sentinelRef.current;
    if (!armed || sentinel === null || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: LOAD_MORE_MARGIN },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  });

  if (!hasMore) {
    return null;
  }
  return (
    <div ref={sentinelRef} className="flex justify-center py-4">
      {isLoadingMore ? (
        <Spinner className="text-muted-foreground size-5" />
      ) : (
        <Button variant="outline" size="sm" onClick={loadMore}>
          Load more
        </Button>
      )}
    </div>
  );
}

type CardRecords = Extract<WorkspaceRecordsResult, { kind: "card" }>;
type DeskRecords = Extract<WorkspaceRecordsResult, { kind: "desk" }>;
type RowRecords = Extract<WorkspaceRecordsResult, { kind: "face" | "printing" }>;

function CardsTable({ records }: { records: CardRecords }) {
  const { data: setsData } = useSets();
  const { sets } = setsData;
  const languages = useLanguageList().map((language) => language.code);
  const rows = sortCardsByCatalogOrder(records.rows, {
    languages,
    sets: sets.map((set) => set.slug),
  });
  const { data: reviewData } = useQuery(reviewCardsQueryOptions());
  const reviewByKey = reviewCardsByKey(reviewData?.cards ?? NO_REVIEW_CARDS);
  const columns: AdminColumnDef<CandidateCardSummaryResponse>[] = [
    {
      header: "Card",
      id: "name",
      wrap: true,
      sortValue: (row) => row.name,
      cell: <CardNameCell />,
    },
    {
      header: "First set",
      id: "set",
      width: "w-[22%]",
      sortValue: (row) => firstSetOf(row, sets)?.index ?? null,
      cell: <CardSetCell />,
    },
    {
      header: "Printings",
      id: "printings",
      width: "w-24",
      align: "right",
      sortValue: cardPrintingCount,
      sortFirst: "desc",
      cell: <CardPrintingsCell />,
    },
    {
      header: "Pending",
      id: "pending",
      sortValue: (row) => {
        const review = reviewByKey.get(summaryReviewKey(row));
        return review === undefined ? 0 : pendingCount(review);
      },
      sortFirst: "desc",
      cell: <CardPendingCell reviewByKey={reviewByKey} />,
    },
    {
      header: "Updated",
      id: "updated",
      width: "w-24",
      align: "right",
      sortValue: (row) => row.updatedAt,
      sortFirst: "desc",
      cell: <InstantCell<CandidateCardSummaryResponse> at={(row) => row.updatedAt} relative />,
    },
  ];

  return (
    <AdminTable
      columns={columns}
      data={rows}
      getRowKey={cardSummaryKey}
      emptyText="No cards found."
      virtualize={{ rowHeight: ROW_HEIGHT, stackedRowHeight: STACKED_ROW_HEIGHT }}
      stacked
      rowClassName={relativeRow}
      minWidth="min-w-[720px]"
    />
  );
}

function PrintingsTable({ records, sort }: { records: RowRecords; sort: ServerSort }) {
  const { labels } = useEnumOrders();

  const columns: AdminColumnDef<WorkspaceRecordRow>[] = [
    {
      header: "Printing",
      id: "name",
      sortKey: "name",
      wrap: true,
      cell: <PrintingNameCell />,
    },
    {
      header: "Public code",
      id: "codes",
      sortKey: "code",
      width: "w-40",
      cell: <PrintingCodesCell />,
    },
    { header: "Lang", id: "language", sortKey: "language", width: "w-16", cell: <LanguageCell /> },
    {
      header: "Finish",
      id: "finish",
      sortKey: "finish",
      width: "w-24",
      cell: <FinishCell finishLabels={labels.finishes} />,
    },
    {
      header: "Updated",
      id: "updated",
      sortKey: "updated",
      sortFirst: "desc",
      width: "w-24",
      align: "right",
      cell: <InstantCell<WorkspaceRecordRow> at={(row) => row.updatedAt} relative />,
    },
  ];

  return (
    <AdminTable
      columns={columns}
      data={records.rows}
      getRowKey={(row) => row.id}
      emptyText="No printings found."
      serverSort={sort}
      virtualize={{ rowHeight: ROW_HEIGHT, stackedRowHeight: STACKED_ROW_HEIGHT }}
      stacked
      rowClassName={relativeRow}
      minWidth="min-w-[820px]"
      footer={
        <LoadMoreFooter
          hasMore={records.hasMore}
          isLoadingMore={records.isLoadingMore}
          loadMore={records.loadMore}
        />
      }
    />
  );
}

function FacesTable({ records, sort }: { records: RowRecords; sort: ServerSort }) {
  const { labels } = useEnumOrders();
  const columns: AdminColumnDef<WorkspaceRecordRow>[] = [
    {
      header: "Face",
      id: "name",
      sortKey: "name",
      wrap: true,
      cell: <FaceNameCell artVariantLabels={labels.artVariants} />,
    },
    {
      header: "Short code",
      id: "code",
      sortKey: "code",
      width: "w-32",
      cell: <FaceCodeCell />,
    },
    { header: "Lang", id: "language", sortKey: "language", width: "w-16", cell: <LanguageCell /> },
    {
      header: "Finish",
      id: "finish",
      sortKey: "finish",
      width: "w-24",
      cell: <FinishCell finishLabels={labels.finishes} />,
    },
    { header: "Flags", id: "status", wrap: true, cell: <FaceStatusCell /> },
    {
      header: "Updated",
      id: "updated",
      sortKey: "updated",
      sortFirst: "desc",
      width: "w-24",
      align: "right",
      cell: <InstantCell<WorkspaceRecordRow> at={(row) => row.updatedAt} relative />,
    },
  ];

  return (
    <AdminTable
      columns={columns}
      data={records.rows}
      getRowKey={(row) => row.id}
      emptyText="No faces found."
      serverSort={sort}
      virtualize={{ rowHeight: ROW_HEIGHT, stackedRowHeight: STACKED_ROW_HEIGHT }}
      stacked
      rowClassName={relativeRow}
      minWidth="min-w-[860px]"
      footer={
        <LoadMoreFooter
          hasMore={records.hasMore}
          isLoadingMore={records.isLoadingMore}
          loadMore={records.loadMore}
        />
      }
    />
  );
}

function DeskTable({ records }: { records: DeskRecords }) {
  const rows = records.rows;

  const { data: markerData } = useMarkers();
  const { labels } = useEnumOrders();
  const { channels } = useValueLabels();
  const markerLabels = labelMap(markerData.markers);

  const columns: AdminColumnDef<DeskRow>[] = [
    {
      header: "Printing",
      id: "name",
      wrap: true,
      cell: <DeskNameCell markerLabels={markerLabels} />,
    },
    { header: "Codes", id: "codes", width: "w-40", cell: <DeskCodesCell /> },
    {
      header: "Finish",
      id: "finish",
      width: "w-24",
      cell: <FinishCell finishLabels={labels.finishes} />,
    },
    { header: "Lang", id: "language", width: "w-16", cell: <LanguageCell /> },
    {
      header: "Channel",
      id: "channel",
      wrap: true,
      cell: <DeskChannelCell channels={channels} />,
    },
    { header: "Status", id: "status", width: "w-28", cell: <DeskStatusCell /> },
    { header: "Images", id: "images", width: "w-24", align: "right", cell: <DeskImagesCell /> },
    {
      header: "Updated",
      id: "updated",
      width: "w-24",
      align: "right",
      cell: <InstantCell<DeskRow> at={(row) => row.updatedAt} relative />,
    },
  ];

  return (
    <AdminTable
      columns={columns}
      data={rows}
      getRowKey={(row) => row.printingId}
      emptyText="No printings found."
      virtualize={{ rowHeight: ROW_HEIGHT, stackedRowHeight: STACKED_ROW_HEIGHT }}
      stacked
      rowClassName={relativeRow}
      minWidth="min-w-[960px]"
    />
  );
}

export function RecordsTable({
  records,
  sort,
}: {
  records: WorkspaceRecordsResult;
  sort: ServerSort;
}) {
  switch (records.kind) {
    case "card": {
      return <CardsTable records={records} />;
    }
    case "desk": {
      return <DeskTable records={records} />;
    }
    case "printing": {
      return <PrintingsTable records={records} sort={sort} />;
    }
    case "face": {
      return <FacesTable records={records} sort={sort} />;
    }
  }
}
