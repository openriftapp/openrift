import type { WorkspaceQueueItem } from "@openrift/shared/contracts/admin/catalog-workspace";

const IMAGE_REASONS: ReadonlySet<string> = new Set(["new-image", "image-rehost-failed"]);

const FIELD_REASONS: ReadonlySet<string> = new Set(["source-difference", "contributor-proposal"]);

export interface FaceWork {
  pendingImages: number;
  pendingFields: number;
}

interface PrintingWork {
  pendingFields: number;
}

export function faceWorkCounts(items: readonly WorkspaceQueueItem[]): Map<string, FaceWork> {
  const work = new Map<string, FaceWork>();
  for (const item of items) {
    if (item.owner !== "face") {
      continue;
    }
    const entry = work.get(item.ownerId) ?? { pendingImages: 0, pendingFields: 0 };
    if (IMAGE_REASONS.has(item.reason)) {
      entry.pendingImages += Math.max(item.decisions, 1);
    } else {
      entry.pendingFields += Math.max(item.fields.length, 1);
    }
    work.set(item.ownerId, entry);
  }
  return work;
}

export function printingWorkCounts(
  items: readonly WorkspaceQueueItem[],
): Map<string, PrintingWork> {
  const work = new Map<string, PrintingWork>();
  for (const item of items) {
    if (item.owner !== "printing" || item.segment !== "open" || !FIELD_REASONS.has(item.reason)) {
      continue;
    }
    const entry = work.get(item.ownerId) ?? { pendingFields: 0 };
    entry.pendingFields += Math.max(item.fields.length, 1);
    work.set(item.ownerId, entry);
  }
  return work;
}
