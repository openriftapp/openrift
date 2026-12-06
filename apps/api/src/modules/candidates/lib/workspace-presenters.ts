import {
  COMPARABLE_CARD_FIELDS,
  COMPARABLE_PRINTING_FIELDS,
  differingFields,
  hasFieldValue,
  isDismissedValue,
} from "@openrift/shared/catalog-field-compare";
import type {
  WorkspaceOwner,
  WorkspaceQueueItem,
  WorkspaceQueueResponse,
  WorkspaceReason,
  WorkspaceEvent,
  WorkspaceRecordRow,
  WorkspaceSegment,
} from "@openrift/shared/contracts/admin/catalog-workspace";
import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import { marketplaceLabel } from "@openrift/shared/marketplace";
import { isPrintingLevelField } from "@openrift/shared/printing-field-level";
import { normalizeProvidedPrintingRecord } from "@openrift/shared/printing-value-normalize";
import { withoutCoveredRelease } from "@openrift/shared/set-release";
import { listingCardOwnerId, listingOwnerId } from "@openrift/shared/workspace-listing-key";

import { classifyAgainstLive } from "../../../lib/image-fingerprint.js";
import type {
  UnassignedListings,
  UnmatchedListing,
} from "../../marketplace/lib/unassigned-listings.js";
import type {
  WorkspaceCardDifferenceRow,
  WorkspaceDraftRow,
  WorkspaceInactiveImageRow,
  WorkspaceLinkedPrintingRow,
  WorkspaceNewPrintingRow,
} from "../repositories/workspace-queue.js";
import type {
  WorkspaceEventRow,
  WorkspaceFaceRecordDbRow,
  WorkspacePrintingRecordDbRow,
} from "../repositories/workspace-records.js";
import { candidatePrintingLabel } from "./candidate-printing-accept.js";

interface WorkspaceSubmissionRow {
  id: string;
  provider: string;
  cardName: string;
  candidateCardId: string;
  cardSlug: string | null;
  createdAt: Date;
}

export interface WorkspaceQueueSources {
  cardDifferences: WorkspaceCardDifferenceRow[];
  drafts: WorkspaceDraftRow[];
  linkedPrintings: WorkspaceLinkedPrintingRow[];
  newPrintings: WorkspaceNewPrintingRow[];
  inactiveImages: WorkspaceInactiveImageRow[];
  submissions: WorkspaceSubmissionRow[];
  costKeywords: string[];
  listings?: UnassignedListings;
}

export interface WorkspaceQueueEntry {
  item: WorkspaceQueueItem;
  printingIds: string[];
}

interface Accumulator {
  base: Omit<WorkspaceQueueItem, "decisions" | "fields" | "createdAt">;
  fields: Set<string>;
  createdAt: Date;
  printingIds: Set<string>;
}

class EntryCollector {
  private readonly byId = new Map<string, Accumulator>();

  add(
    base: Omit<WorkspaceQueueItem, "decisions" | "fields" | "createdAt">,
    fields: readonly string[],
    createdAt: Date,
    printingIds: readonly string[] = [],
  ): void {
    const existing = this.byId.get(base.id);
    if (existing === undefined) {
      this.byId.set(base.id, {
        base,
        fields: new Set(fields),
        createdAt,
        printingIds: new Set(printingIds),
      });
      return;
    }
    for (const field of fields) {
      existing.fields.add(field);
    }
    for (const printingId of printingIds) {
      existing.printingIds.add(printingId);
    }
    if (createdAt < existing.createdAt) {
      existing.createdAt = createdAt;
    }
  }

  entries(): WorkspaceQueueEntry[] {
    return [...this.byId.values()].map((acc) => ({
      item: {
        ...acc.base,
        decisions: Math.max(acc.fields.size, 1),
        fields: [...acc.fields],
        createdAt: acc.createdAt.toISOString(),
      },
      printingIds: [...acc.printingIds],
    }));
  }
}

function itemId(owner: WorkspaceOwner, reason: WorkspaceReason, ...parts: string[]): string {
  return [owner, reason, ...parts].join(":");
}

function itemBase(
  owner: WorkspaceOwner,
  segment: WorkspaceSegment,
  reason: WorkspaceReason,
  ownerId: string,
  key: string | null,
  rest: Pick<WorkspaceQueueItem, "cardSlug" | "cardName" | "label" | "provider" | "isContributor">,
): Omit<WorkspaceQueueItem, "decisions" | "fields" | "createdAt"> {
  const id = key === null ? itemId(owner, reason, ownerId) : itemId(owner, reason, ownerId, key);
  return { id, owner, segment, ownerId, reason, ...rest };
}

function faceLabel(shortCode: string, isBack: boolean): string {
  return isBack ? `${shortCode} back` : shortCode;
}

interface LinkedPrintingDifferences {
  faceFields: string[];
  printingFields: string[];
  newImage: boolean;
}

export function cardSourceDifferences(row: Pick<WorkspaceCardDifferenceRow, "candidate" | "live">) {
  return differingFields(
    COMPARABLE_CARD_FIELDS,
    row.live,
    row.candidate,
    row.candidate.dismissedValues,
  );
}

export function linkedPrintingDifferences(
  row: Pick<WorkspaceLinkedPrintingRow, "candidate" | "live" | "printedTotal"> & {
    provider?: string;
  },
  costKeywords: readonly string[],
): LinkedPrintingDifferences {
  const { imageUrl, imageFingerprint, dismissedValues, ...candidate } = row.candidate;
  const { imageUrls, imageFingerprints, ...live } = row.live;
  const newImage =
    hasFieldValue(imageUrl) &&
    !isDismissedValue(dismissedValues, "imageUrl", imageUrl) &&
    !imageUrls.includes(imageUrl as string) &&
    (row.provider === USER_SUBMISSION_PROVIDER ||
      classifyAgainstLive(imageFingerprint, imageFingerprints) !== "same");
  const normalized = normalizeProvidedPrintingRecord(candidate, {
    costKeywords,
    printedTotal: row.printedTotal,
  });
  const fields = withoutCoveredRelease(
    differingFields(COMPARABLE_PRINTING_FIELDS, live, normalized, dismissedValues),
    live,
    normalized,
  );
  return {
    faceFields: fields.filter((field) => !isPrintingLevelField(field)),
    printingFields: fields.filter((field) => isPrintingLevelField(field)),
    newImage,
  };
}

export function buildWorkspaceQueueEntries(sources: WorkspaceQueueSources): WorkspaceQueueEntry[] {
  const collector = new EntryCollector();
  const submissionCardFields = new Map<string, string[]>();

  for (const row of sources.cardDifferences) {
    const fields = cardSourceDifferences(row);
    if (row.provider === USER_SUBMISSION_PROVIDER) {
      submissionCardFields.set(row.id, fields);
      continue;
    }
    if (fields.length === 0) {
      continue;
    }
    collector.add(
      itemBase("card", "open", "source-difference", row.cardSlug, row.provider, {
        cardSlug: row.cardSlug,
        cardName: row.cardName,
        label: row.cardName,
        provider: row.provider,
        isContributor: false,
      }),
      fields,
      row.createdAt,
    );
  }

  const draftsByNormName = Map.groupBy(sources.drafts, (row) => row.normName);
  for (const [normName, rows] of draftsByNormName) {
    const [first] = rows.toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    if (first === undefined) {
      continue;
    }
    collector.add(
      itemBase("card", "new", "new-card", normName, null, {
        cardSlug: null,
        cardName: first.name,
        label: first.name,
        provider: first.provider,
        isContributor: rows.some((row) => row.provider === USER_SUBMISSION_PROVIDER),
      }),
      [],
      first.createdAt,
    );
  }

  const coveredSubmissions = new Set<string>();
  for (const row of sources.linkedPrintings) {
    const { faceFields, printingFields, newImage } = linkedPrintingDifferences(
      row,
      sources.costKeywords,
    );
    const isContributor = row.provider === USER_SUBMISSION_PROVIDER;
    const reason: WorkspaceReason = isContributor ? "contributor-proposal" : "source-difference";
    const key = isContributor ? row.candidateCardId : row.provider;
    const label = faceLabel(row.faceShortCode, row.side === 2);
    const shared = { cardSlug: row.cardSlug, cardName: row.cardName, provider: row.provider };
    if (faceFields.length > 0) {
      collector.add(
        itemBase("face", "open", reason, row.faceId, key, { ...shared, label, isContributor }),
        faceFields,
        row.createdAt,
        [row.printingId],
      );
    }
    if (printingFields.length > 0) {
      collector.add(
        itemBase("printing", "open", reason, row.printingId, key, {
          ...shared,
          label: row.printingLabel,
          isContributor,
        }),
        printingFields,
        row.createdAt,
        [row.printingId],
      );
    }
    if (newImage) {
      collector.add(
        itemBase("face", "open", "new-image", row.faceId, key, { ...shared, label, isContributor }),
        [],
        row.createdAt,
        [row.printingId],
      );
    }
    if (isContributor && (faceFields.length > 0 || printingFields.length > 0 || newImage)) {
      coveredSubmissions.add(row.candidateCardId);
    }
  }

  for (const row of sources.newPrintings) {
    collector.add(
      itemBase("printing", "new", "new-printing", row.id, null, {
        cardSlug: row.cardSlug,
        cardName: row.cardName,
        label: [candidatePrintingLabel(row), ...row.markerSlugs].join(" "),
        provider: row.provider,
        isContributor: row.provider === USER_SUBMISSION_PROVIDER,
      }),
      [],
      row.createdAt,
    );
    if (row.provider === USER_SUBMISSION_PROVIDER) {
      coveredSubmissions.add(row.candidateCardId);
    }
  }

  for (const row of sources.inactiveImages) {
    const reason = row.rehostFailed ? "image-rehost-failed" : "new-image";
    const key = row.faceImageId ?? `substitute-${row.imageFileId}`;
    const label = faceLabel(row.shortCode, row.isBack);
    collector.add(
      itemBase("face", "open", reason, row.faceId, key, {
        cardSlug: row.cardSlug,
        cardName: row.cardName,
        label: row.faceImageId === null ? `${label} substitute art` : label,
        provider: null,
        isContributor: !row.rehostFailed,
      }),
      [],
      row.createdAt,
      row.printingIds,
    );
  }

  for (const row of sources.submissions) {
    if (row.cardSlug === null) {
      continue;
    }
    const fields = submissionCardFields.get(row.candidateCardId) ?? [];
    if (fields.length === 0 && coveredSubmissions.has(row.candidateCardId)) {
      continue;
    }
    collector.add(
      itemBase("card", "open", "contributor-proposal", row.cardSlug, row.id, {
        cardSlug: row.cardSlug,
        cardName: row.cardName,
        label: row.cardName,
        provider: row.provider,
        isContributor: true,
      }),
      fields,
      row.createdAt,
    );
  }

  for (const listing of sources.listings?.suggested ?? []) {
    collector.add(
      itemBase("printing", "open", "listing", listing.printingId, listing.marketplace, {
        cardSlug: listing.cardSlug,
        cardName: listing.cardName,
        label: listing.printingLabel,
        provider: marketplaceLabel(listing.marketplace),
        isContributor: false,
      }),
      ["listing"],
      listing.createdAt,
      [listing.printingId],
    );
  }

  const unmatched = sources.listings?.unmatched ?? [];
  for (const listing of unmatched) {
    if (listing.card !== null) {
      continue;
    }
    collector.add(
      itemBase("printing", "new", "listing", listingOwnerId(listing), null, {
        cardSlug: null,
        cardName: listing.productName,
        label: `${listing.productName} · ${variantText(listing)}`,
        provider: marketplaceLabel(listing.marketplace),
        isContributor: false,
      }),
      [],
      listing.createdAt,
    );
  }

  return [...collector.entries(), ...cardListingEntries(unmatched)];
}

function variantText(variant: { finish: string; language: string | null }): string {
  return [variant.finish, variant.language].filter(Boolean).join(" ");
}

function cardListingEntries(listings: readonly UnmatchedListing[]): WorkspaceQueueEntry[] {
  const byCard = Map.groupBy(
    listings.filter((listing) => listing.card !== null),
    (listing) => listing.card?.slug ?? "",
  );
  return [...byCard].map(([cardSlug, rows]) => {
    const variants = [...Map.groupBy(rows, (row) => `${row.language ?? ""}|${row.finish}`).values()]
      .map((group) => ({
        language: group[0]?.language ?? null,
        finish: group[0]?.finish ?? "",
        count: group.length,
      }))
      .toSorted(
        (a, b) =>
          b.count - a.count ||
          (a.language ?? "").localeCompare(b.language ?? "") ||
          a.finish.localeCompare(b.finish),
      );
    const [only, ...others] = new Set(rows.map((row) => row.marketplace));
    const oldest = Math.min(...rows.map((row) => row.createdAt.getTime()));
    const cardName = rows[0]?.card?.name ?? cardSlug;
    return {
      item: {
        ...itemBase("printing", "new", "listing", listingCardOwnerId(cardSlug), null, {
          cardSlug,
          cardName,
          label: cardName,
          provider: only !== undefined && others.length === 0 ? marketplaceLabel(only) : null,
          isContributor: false,
        }),
        decisions: variants.length,
        fields: [],
        variants,
        createdAt: new Date(oldest).toISOString(),
      },
      printingIds: [],
    };
  });
}

export function toWorkspaceQueueResponse(
  items: readonly WorkspaceQueueItem[],
): WorkspaceQueueResponse {
  return { items: items.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt)) };
}

export interface DeskRecordScope {
  promoIds: ReadonlySet<string>;
  createdIds: ReadonlySet<string>;
}

function recordBase(row: WorkspaceFaceRecordDbRow | WorkspacePrintingRecordDbRow) {
  return {
    id: row.id,
    cardSlug: row.cardSlug,
    cardName: row.cardName,
    cardType: row.cardType,
    setName: row.setName,
    shortCode: row.shortCode,
    language: row.language,
    finish: row.finish,
    rarity: row.rarity,
    imageUrl: row.imageUrl,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toWorkspacePrintingRow(
  row: WorkspacePrintingRecordDbRow,
  desk?: DeskRecordScope,
): WorkspaceRecordRow {
  const printing = {
    ...recordBase(row),
    faceCount: row.faceCount,
    publicCode: row.publicCode,
    isDoubleSided: row.isDoubleSided,
    pairedFace: row.pairedFace,
    imageCount: row.imageCount,
    markers: row.markers,
    channelLabel: row.channelLabel,
    status: row.status,
  };
  if (desk === undefined) {
    return printing;
  }
  return {
    ...printing,
    isPromo: desk.promoIds.has(row.id),
    createdByMe: desk.createdIds.has(row.id),
  };
}

export function toWorkspaceFaceRow(row: WorkspaceFaceRecordDbRow): WorkspaceRecordRow {
  return {
    ...recordBase(row),
    printingCount: row.printingCount,
    artist: row.artist,
    artVariant: row.artVariant,
    imageState: row.imageState,
  };
}

export function toWorkspaceEvent(row: WorkspaceEventRow): WorkspaceEvent {
  return {
    id: row.id,
    actorUserId: row.actorUserId,
    actorName: row.actorName,
    actorEmail: null,
    entityLabel: row.entityLabel,
    oldValues: row.oldValues,
    newValues: row.newValues,
    action: row.action,
    label: row.entityLabel ?? row.cardSlug ?? row.entityId ?? "",
    entityType: row.entityType,
    entityId: row.entityId,
    cardSlug: row.cardSlug,
    createdAt: row.createdAt.toISOString(),
  };
}
