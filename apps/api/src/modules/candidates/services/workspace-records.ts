import type {
  WorkspaceQueueItem,
  WorkspaceRecordFilter,
  WorkspaceRecordsInput,
  WorkspaceRecordsResponse,
} from "@openrift/shared/contracts/admin/catalog-workspace";
import { WORKSPACE_RECORD_FILTERS } from "@openrift/shared/contracts/admin/catalog-workspace";

import type { AdminAccess } from "../../../middleware/require-admin.js";
import type { FaceWork } from "../lib/record-work.js";
import { faceWorkCounts, printingWorkCounts } from "../lib/record-work.js";
import type { DeskRecordScope } from "../lib/workspace-presenters.js";
import { toWorkspaceFaceRow, toWorkspacePrintingRow } from "../lib/workspace-presenters.js";
import type { WorkspaceRecordsPage } from "../repositories/workspace-records.js";
import type { WorkspaceRepos } from "./workspace-queue.js";
import { deskScopeFor } from "./workspace-queue.js";

const DEFAULT_LIMIT = 100;

/** The cursor is the number of rows already sent; the contract allows digits only. */
export function offsetCursor(cursor: string | undefined): number {
  return cursor === undefined ? 0 : Number(cursor);
}

function narrowFilter<K extends keyof typeof WORKSPACE_RECORD_FILTERS>(
  kind: K,
  filter?: WorkspaceRecordFilter,
): (typeof WORKSPACE_RECORD_FILTERS)[K][number] | undefined {
  const allowed: readonly WorkspaceRecordFilter[] = WORKSPACE_RECORD_FILTERS[kind];
  return filter !== undefined && allowed.includes(filter)
    ? (filter as (typeof WORKSPACE_RECORD_FILTERS)[K][number])
    : undefined;
}

function toPage<R, T>(
  result: WorkspaceRecordsPage<R>,
  limit: number,
  present: (row: R) => T,
  offset: number,
): { rows: T[]; nextCursor: string | null; total: number } {
  const page = result.rows.slice(0, limit);
  const nextCursor = result.rows.length > limit ? String(offset + limit) : null;
  return { rows: page.map((row) => present(row)), nextCursor, total: result.total };
}

function faceIdsFor(
  work: ReadonlyMap<string, FaceWork>,
  filter?: WorkspaceRecordFilter,
): string[] | undefined {
  if (filter === "needs-review") {
    return [...work.keys()];
  }
  if (filter === "new-images") {
    return [...work].filter(([, entry]) => entry.pendingImages > 0).map(([id]) => id);
  }
  return undefined;
}

export async function listWorkspaceRecords(
  repos: Pick<WorkspaceRepos, "workspaceRecords" | "adminEvents">,
  options: {
    access: AdminAccess | null;
    userId: string;
    input: WorkspaceRecordsInput;
    loadRecordItems?: (desk: DeskRecordScope | undefined) => Promise<readonly WorkspaceQueueItem[]>;
  },
): Promise<WorkspaceRecordsResponse> {
  const { input } = options;
  const limit = input.limit ?? DEFAULT_LIMIT;
  const desk = await deskScopeFor(repos, options.access, options.userId);
  const sort =
    input.sort === undefined ? undefined : { key: input.sort, direction: input.direction ?? "asc" };
  const offset = offsetCursor(input.cursor);
  const query = {
    q: input.q,
    limit,
    offset,
    setSlug: input.set,
    sort,
    printingIds:
      desk === undefined ? undefined : [...new Set([...desk.promoIds, ...desk.createdIds])],
  };
  const needsItems = input.kind === "face" || input.filter === "needs-review";
  const items = needsItems ? ((await options.loadRecordItems?.(desk)) ?? []) : [];
  if (input.kind === "face") {
    const work = faceWorkCounts(items);
    const filter = narrowFilter("face", input.filter);
    const result = await repos.workspaceRecords.listFaceRecords({
      ...query,
      filter: filter === "needs-review" || filter === "new-images" ? undefined : filter,
      faceIds: faceIdsFor(work, filter),
    });
    return toPage(
      result,
      limit,
      (row) => ({ ...toWorkspaceFaceRow(row), ...work.get(row.id) }),
      offset,
    );
  }
  let mineIds: string[] | undefined;
  if (input.filter === "mine") {
    mineIds =
      desk === undefined
        ? await repos.adminEvents.printingIdsCreatedBy(options.userId)
        : [...desk.createdIds];
  }
  const work = printingWorkCounts(items);
  const filter = narrowFilter("printing", input.filter);
  const result = await repos.workspaceRecords.listPrintingRecords({
    ...query,
    printingIds:
      filter === "needs-review"
        ? [...work.keys()].filter((id) => query.printingIds?.includes(id) ?? true)
        : query.printingIds,
    filter: filter === "needs-review" ? undefined : filter,
    mineIds,
  });
  return toPage(
    result,
    limit,
    (row) => ({ ...toWorkspacePrintingRow(row, desk), ...work.get(row.id) }),
    offset,
  );
}
