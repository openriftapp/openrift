import type { SellLine } from "@openrift/shared/store-list-plan";

export interface StoreScanBatch {
  id: string;
  rows: { printingId: string; count: number }[];
}

export function batchCards(batch: StoreScanBatch): number {
  return batch.rows.reduce((sum, row) => sum + row.count, 0);
}

export function batchLines(batch: StoreScanBatch, condition: string | null): SellLine[] {
  return batch.rows.map(({ printingId, count }) => ({
    printingId,
    condition,
    quantity: count,
    priceCents: null,
  }));
}

/** A refusal saved nothing. Any other failure may have, so the same batch has to go again. */
export function wasRefused(error: unknown): boolean {
  if (!(error instanceof Error) || !("status" in error)) {
    return false;
  }
  const { status } = error;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 408;
}
