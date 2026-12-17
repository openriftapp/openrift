import type { CopyMetadataPatch } from "@openrift/shared/types/api/collection";

export const BULK_KEEP = "__keep";
export const BULK_UNRECORDED = "__unrecorded";
export const BULK_ALTERED = "__altered";
export const BULK_UNALTERED = "__unaltered";

export interface BulkCopyDetailsChoice {
  condition: string;
  altered: string;
  proxy?: string;
}

export function bulkCopyDetailsPatch({
  condition,
  altered,
  proxy = BULK_KEEP,
}: BulkCopyDetailsChoice): CopyMetadataPatch {
  const patch: CopyMetadataPatch = {};
  if (condition === BULK_UNRECORDED) {
    patch.condition = null;
    patch.grader = null;
    patch.grade = null;
  } else if (condition !== BULK_KEEP) {
    patch.condition = condition;
  }
  if (altered !== BULK_KEEP) {
    patch.isAltered = altered === BULK_ALTERED;
  }
  if (proxy !== BULK_KEEP) {
    patch.isProxy = proxy === "proxy";
  }
  return patch;
}
