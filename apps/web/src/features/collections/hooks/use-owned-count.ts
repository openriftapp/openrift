import type {
  CopyCollectionBreakdownEntry,
  CopyResponse,
} from "@openrift/shared/types/api/collection";
import type { Finish } from "@openrift/shared/types/enums";
import { eq, inArray, useLiveQuery } from "@tanstack/react-db";

import { useCollectionsList } from "@/features/collections/hooks/use-collections";
import { useCopiesCollection } from "@/features/collections/hooks/use-copies-collection";

export function sumCounts(
  a: Readonly<Record<string, number>>,
  b: Readonly<Record<string, number>>,
): Record<string, number> {
  const sum: Record<string, number> = { ...a };
  for (const [key, count] of Object.entries(b)) {
    sum[key] = (sum[key] ?? 0) + count;
  }
  return sum;
}

function aggregateTotals(copies: readonly CopyResponse[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const copy of copies) {
    // Group copies belong to the group, not the viewer; excluded from personal totals.
    if (copy.groupId !== null || copy.isProxy) {
      continue;
    }
    totals[copy.printingId] = (totals[copy.printingId] ?? 0) + 1;
  }
  return totals;
}

export function aggregateScopedCount(
  copies: readonly CopyResponse[],
  collectionId?: string,
): { count: number; totalCount: number } {
  let totalCount = 0;
  for (const copy of copies) {
    if (copy.groupId === null && !copy.isProxy) {
      totalCount += 1;
    }
  }
  if (collectionId === undefined) {
    return { count: totalCount, totalCount };
  }
  let count = 0;
  for (const copy of copies) {
    if (copy.collectionId === collectionId && !copy.isProxy) {
      count += 1;
    }
  }
  return { count, totalCount };
}

export function aggregateScopedTotals(
  copies: readonly CopyResponse[],
  printingIds: readonly string[],
  collectionId?: string,
): {
  totals: Record<string, number>;
  total: number;
  allTotals: Record<string, number>;
  allTotal: number;
  removable: Record<string, number>;
} {
  const allTotals = aggregateTotals(copies);
  let allTotal = 0;
  for (const id of new Set(printingIds)) {
    allTotal += allTotals[id] ?? 0;
  }
  if (collectionId === undefined) {
    return { totals: allTotals, total: allTotal, allTotals, allTotal, removable: allTotals };
  }
  const totals: Record<string, number> = {};
  const removable: Record<string, number> = {};
  for (const copy of copies) {
    if (copy.collectionId !== collectionId) {
      continue;
    }
    removable[copy.printingId] = (removable[copy.printingId] ?? 0) + 1;
    if (!copy.isProxy) {
      totals[copy.printingId] = (totals[copy.printingId] ?? 0) + 1;
    }
  }
  let total = 0;
  for (const id of new Set(printingIds)) {
    total += totals[id] ?? 0;
  }
  return { totals, total, allTotals, allTotal, removable };
}

export function useOwnedCount(enabled: boolean): {
  data: Record<string, number> | undefined;
} {
  const copiesCollection = useCopiesCollection();

  // A null queryFn result disables the live query entirely, so it never subscribes
  // for a logged-out viewer (the copies endpoint requires auth).
  const { data: copies } = useLiveQuery({
    query: (q) => (enabled && copiesCollection ? q.from({ copy: copiesCollection }) : null),
  });

  if (!enabled || !copies) {
    return { data: undefined };
  }
  return { data: aggregateTotals(copies) };
}

export function useOwnedCountFor(
  printingId: string,
  enabled: boolean,
  collectionId?: string,
): { data: { count: number; totalCount: number } | undefined } {
  const copiesCollection = useCopiesCollection();

  const { data: copies } = useLiveQuery({
    query: (q) =>
      enabled && copiesCollection
        ? q.from({ copy: copiesCollection }).where(({ copy }) => eq(copy.printingId, printingId))
        : null,
  });

  if (!enabled || !copies) {
    return { data: undefined };
  }
  return { data: aggregateScopedCount(copies, collectionId) };
}

export function useOwnedCountsForPrintings(
  printingIds: readonly string[],
  enabled: boolean,
  collectionId?: string,
): {
  data: ReturnType<typeof aggregateScopedTotals> | undefined;
} {
  const copiesCollection = useCopiesCollection();

  const { data: copies } = useLiveQuery({
    query: (q) =>
      enabled && copiesCollection && printingIds.length > 0
        ? q
            .from({ copy: copiesCollection })
            .where(({ copy }) => inArray(copy.printingId, [...printingIds]))
        : null,
  });

  if (!enabled || !copies) {
    return { data: undefined };
  }
  return { data: aggregateScopedTotals(copies, printingIds, collectionId) };
}

export interface TileOwnedCounts {
  count: number;
  total: number;
  totalCount: number | undefined;
  allTotal: number;
  removable: number;
}

export function tileOwnedCounts(
  data:
    | {
        totals: Record<string, number>;
        total: number;
        allTotal: number;
        removable: Record<string, number>;
      }
    | undefined,
  printingId: string,
  siblingIds: readonly string[] | undefined,
): TileOwnedCounts {
  const widens = siblingIds !== undefined && siblingIds.length > 1;
  const total = data?.total ?? 0;
  return {
    count: data?.totals[printingId] ?? 0,
    total,
    totalCount: data && widens ? total : undefined,
    allTotal: data?.allTotal ?? 0,
    removable: data?.removable[printingId] ?? 0,
  };
}

/** `totalCount` widens over `siblingIds`; omit or pass one id to keep it undefined. */
export function useTileOwnedCounts(
  printingId: string,
  siblingIds: readonly string[] | undefined,
  enabled: boolean,
  collectionId?: string,
): TileOwnedCounts {
  const ids = siblingIds !== undefined && siblingIds.length > 0 ? siblingIds : [printingId];
  const { data } = useOwnedCountsForPrintings(ids, enabled, collectionId);
  return tileOwnedCounts(data, printingId, siblingIds);
}

export function useCopyRowsForPrintings(
  printingIds: readonly string[],
  enabled: boolean,
  collectionId?: string,
): { data: CopyResponse[] | undefined } {
  const copiesCollection = useCopiesCollection();
  const { data: copies } = useLiveQuery({
    query: (q) =>
      enabled && copiesCollection && printingIds.length > 0
        ? q
            .from({ copy: copiesCollection })
            .where(({ copy }) => inArray(copy.printingId, [...printingIds]))
        : null,
  });

  if (!enabled || !copies) {
    return { data: undefined };
  }
  const filtered =
    collectionId === undefined
      ? copies.filter((copy) => copy.groupId === null)
      : copies.filter((copy) => copy.collectionId === collectionId);
  return { data: filtered };
}

export interface DeckBuildingCounts {
  available: Record<string, number>;
  locked: Record<string, number>;
  lockedLoaned: Record<string, number>;
  lockedReserved: Record<string, number>;
  lockedExcluded: Record<string, number>;
}

export function aggregateDeckBuildingCounts(
  copies: readonly CopyResponse[],
  availabilityById: ReadonlyMap<string, boolean>,
  exemptCollectionId?: string | null,
): DeckBuildingCounts {
  const available: Record<string, number> = {};
  const locked: Record<string, number> = {};
  const lockedLoaned: Record<string, number> = {};
  const lockedReserved: Record<string, number> = {};
  const lockedExcluded: Record<string, number> = {};
  for (const copy of copies) {
    if (copy.isProxy) {
      continue;
    }
    if (copy.onLoan) {
      locked[copy.printingId] = (locked[copy.printingId] ?? 0) + 1;
      lockedLoaned[copy.printingId] = (lockedLoaned[copy.printingId] ?? 0) + 1;
      continue;
    }
    if (copy.reserved) {
      locked[copy.printingId] = (locked[copy.printingId] ?? 0) + 1;
      lockedReserved[copy.printingId] = (lockedReserved[copy.printingId] ?? 0) + 1;
      continue;
    }
    // Unknown collection (create race / stale cache) defaults to available.
    const isAvailable =
      copy.collectionId === exemptCollectionId || (availabilityById.get(copy.collectionId) ?? true);
    if (isAvailable) {
      available[copy.printingId] = (available[copy.printingId] ?? 0) + 1;
    } else if (copy.groupId === null) {
      locked[copy.printingId] = (locked[copy.printingId] ?? 0) + 1;
      lockedExcluded[copy.printingId] = (lockedExcluded[copy.printingId] ?? 0) + 1;
    }
  }
  return { available, locked, lockedLoaned, lockedReserved, lockedExcluded };
}

export function countExcludedAsAvailable(counts: DeckBuildingCounts): DeckBuildingCounts {
  const available = { ...counts.available };
  for (const [printingId, count] of Object.entries(counts.lockedExcluded)) {
    available[printingId] = (available[printingId] ?? 0) + count;
  }
  return {
    ...counts,
    available,
    locked: sumCounts(counts.lockedLoaned, counts.lockedReserved),
    lockedExcluded: {},
  };
}

export function useDeckBuildingCounts(
  enabled: boolean,
  exemptCollectionId?: string | null,
): {
  data: DeckBuildingCounts | undefined;
} {
  const copiesCollection = useCopiesCollection();
  const collections = useCollectionsList();

  const { data: copies } = useLiveQuery({
    query: (q) => (enabled && copiesCollection ? q.from({ copy: copiesCollection }) : null),
  });

  if (!enabled || !copies || !collections) {
    return { data: undefined };
  }

  const availabilityById = new Map<string, boolean>();
  for (const col of collections) {
    availabilityById.set(col.id, col.availableForDeckbuilding);
  }

  return { data: aggregateDeckBuildingCounts(copies, availabilityById, exemptCollectionId) };
}

function aggregateByCollection(
  copies: readonly CopyResponse[],
  collectionNameById: Map<string, string>,
): CopyCollectionBreakdownEntry[] {
  const counts = new Map<string, number>();
  for (const copy of copies) {
    if (copy.groupId !== null || copy.isProxy) {
      continue;
    }
    counts.set(copy.collectionId, (counts.get(copy.collectionId) ?? 0) + 1);
  }
  const result: CopyCollectionBreakdownEntry[] = [];
  for (const [collectionId, count] of counts) {
    result.push({
      collectionId,
      collectionName: collectionNameById.get(collectionId) ?? "",
      count,
    });
  }
  return result;
}

export function useOwnedCollections(
  printingId: string,
  enabled: boolean,
): { data: CopyCollectionBreakdownEntry[] | undefined } {
  const copiesCollection = useCopiesCollection();
  const collections = useCollectionsList();

  const { data: copies } = useLiveQuery({
    query: (q) =>
      enabled && copiesCollection
        ? q.from({ copy: copiesCollection }).where(({ copy }) => eq(copy.printingId, printingId))
        : null,
  });

  if (!enabled || !copies) {
    return { data: undefined };
  }
  const nameById = new Map((collections ?? []).map((col) => [col.id, col.name]));
  return { data: aggregateByCollection(copies, nameById) };
}

export interface OwnedBreakdownVariant {
  printingId: string;
  shortCode: string;
  finish: Finish;
}

export interface VariantCollectionBreakdownEntry<
  V extends OwnedBreakdownVariant = OwnedBreakdownVariant,
> {
  printingId: string;
  shortCode: string;
  finish: Finish;
  printing: V;
  collections: CopyCollectionBreakdownEntry[];
}

export function aggregateByVariant<V extends OwnedBreakdownVariant>(
  copies: readonly CopyResponse[],
  variants: readonly V[],
  collectionNameById: Map<string, string>,
  viewCollectionId?: string,
  kind: "originals" | "proxies" = "originals",
): VariantCollectionBreakdownEntry<V>[] {
  const buckets = new Map<string, Map<string, number>>();
  for (const variant of variants) {
    buckets.set(variant.printingId, new Map());
  }
  for (const copy of copies) {
    if (
      copy.isProxy !== (kind === "proxies") ||
      (copy.groupId !== null && copy.collectionId !== viewCollectionId)
    ) {
      continue;
    }
    const bucket = buckets.get(copy.printingId);
    if (!bucket) {
      continue;
    }
    bucket.set(copy.collectionId, (bucket.get(copy.collectionId) ?? 0) + 1);
  }
  const result: VariantCollectionBreakdownEntry<V>[] = [];
  // A card on both sides of one printing lists that printing once.
  const listed = new Set<string>();
  for (const variant of variants) {
    const bucket = buckets.get(variant.printingId);
    if (!bucket || bucket.size === 0 || listed.has(variant.printingId)) {
      continue;
    }
    listed.add(variant.printingId);
    const collections: CopyCollectionBreakdownEntry[] = [];
    for (const [collectionId, count] of bucket) {
      collections.push({
        collectionId,
        collectionName: collectionNameById.get(collectionId) ?? "",
        count,
      });
    }
    result.push({
      printingId: variant.printingId,
      shortCode: variant.shortCode,
      finish: variant.finish,
      printing: variant,
      collections,
    });
  }
  return result;
}

function useCollectionsByVariants<V extends OwnedBreakdownVariant>(
  variants: readonly V[],
  enabled: boolean,
  kind: "originals" | "proxies",
  viewCollectionId?: string,
): { data: VariantCollectionBreakdownEntry<V>[] | undefined } {
  const copiesCollection = useCopiesCollection();
  const collections = useCollectionsList();

  const { data: copies } = useLiveQuery({
    query: (q) => (enabled && copiesCollection ? q.from({ copy: copiesCollection }) : null),
  });

  if (!enabled || !copies) {
    return { data: undefined };
  }
  const nameById = new Map((collections ?? []).map((col) => [col.id, col.name]));
  return { data: aggregateByVariant(copies, variants, nameById, viewCollectionId, kind) };
}

export function useOwnedCollectionsByVariants<V extends OwnedBreakdownVariant>(
  variants: readonly V[],
  enabled: boolean,
  viewCollectionId?: string,
): { data: VariantCollectionBreakdownEntry<V>[] | undefined } {
  return useCollectionsByVariants(variants, enabled, "originals", viewCollectionId);
}

/** The viewer's own proxies, which every owned count leaves out. */
export function useProxyCollectionsByVariants<V extends OwnedBreakdownVariant>(
  variants: readonly V[],
  enabled: boolean,
): { data: VariantCollectionBreakdownEntry<V>[] | undefined } {
  return useCollectionsByVariants(variants, enabled, "proxies");
}
