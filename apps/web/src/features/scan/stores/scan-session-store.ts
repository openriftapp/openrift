import { sideKey } from "@openrift/shared/printing-side";
import type { Printing } from "@openrift/shared/types/catalog";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface ScanSessionRow {
  printing: Printing;
  count: number;
}

interface PersistedScanRow {
  printingId: string;
  count: number;
}

export interface ScanPendingAdd {
  batchId: string;
  collectionId: string;
  jobs: { id: string; printingId: string }[];
}

/** A stack that was sent to a store's list and has no answer yet. */
export interface ScanPendingStoreAdd {
  id: string;
  slug: string;
  rows: PersistedScanRow[];
}

interface PersistedScanSession {
  rows: PersistedScanRow[];
  scans: number;
  lastScanAt: number | null;
  pending: ScanPendingAdd | null;
  pendingStore: ScanPendingStoreAdd | null;
}

interface RestoredScanSession {
  cards: number;
  lastScanAt: number | null;
}

interface ScanSessionState {
  rows: Map<string, ScanSessionRow>;
  scans: number;
  lastScanAt: number | null;
  restored: PersistedScanSession | null;
  resumed: RestoredScanSession | null;
  pending: ScanPendingAdd | null;
  pendingStore: ScanPendingStoreAdd | null;
  add: (printing: Printing) => void;
  remove: (printingId: string) => void;
  move: (fromPrintingId: string, to: Printing) => void;
  take: (counts: ReadonlyMap<string, number>) => void;
  putBack: (rows: readonly ScanSessionRow[]) => void;
  clear: () => ScanSessionRow[];
  setPending: (pending: ScanPendingAdd) => void;
  clearPending: () => void;
  setPendingStore: (pendingStore: ScanPendingStoreAdd | null) => void;
  restore: (lookupPrinting: (printingId: string) => Printing | undefined) => void;
  dismissResumed: () => void;
  reset: () => void;
}

function readPersistedRow(value: unknown): PersistedScanRow | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const row = value as Record<string, unknown>;
  if (typeof row.printingId !== "string") {
    return null;
  }
  const count = row.count;
  if (typeof count !== "number" || !Number.isFinite(count) || count <= 0) {
    return null;
  }
  return { printingId: row.printingId, count: Math.floor(count) };
}

/**
 * While a rehydrated payload is still waiting for restore(), it IS the
 * session: an early write must persist it unchanged, not the empty rows.
 */
function toPersisted(state: ScanSessionState): PersistedScanSession {
  if (state.restored) {
    return state.restored;
  }
  const rows: PersistedScanRow[] = [];
  for (const row of state.rows.values()) {
    if (row.count <= 0) {
      continue;
    }
    rows.push({ printingId: sideKey(row.printing), count: row.count });
  }
  return {
    rows,
    scans: state.scans,
    lastScanAt: state.lastScanAt,
    pending: state.pending,
    pendingStore: state.pendingStore,
  };
}

function readPersistedPending(value: unknown): ScanPendingAdd | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const pending = value as Record<string, unknown>;
  if (typeof pending.batchId !== "string" || typeof pending.collectionId !== "string") {
    return null;
  }
  if (!Array.isArray(pending.jobs)) {
    return null;
  }
  const jobs: { id: string; printingId: string }[] = [];
  for (const entry of pending.jobs) {
    if (typeof entry !== "object" || entry === null) {
      return null;
    }
    const job = entry as Record<string, unknown>;
    if (typeof job.id !== "string" || typeof job.printingId !== "string") {
      return null;
    }
    jobs.push({ id: job.id, printingId: job.printingId });
  }
  if (jobs.length === 0) {
    return null;
  }
  return { batchId: pending.batchId, collectionId: pending.collectionId, jobs };
}

function readPersistedPendingStore(value: unknown): ScanPendingStoreAdd | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const pending = value as Record<string, unknown>;
  if (
    typeof pending.id !== "string" ||
    typeof pending.slug !== "string" ||
    !Array.isArray(pending.rows)
  ) {
    return null;
  }
  const rows = pending.rows.map((row) => readPersistedRow(row)).filter((row) => row !== null);
  return rows.length === 0 ? null : { id: pending.id, slug: pending.slug, rows };
}

export const useScanSessionStore = create<ScanSessionState>()(
  persist(
    (set, get) => ({
      rows: new Map(),
      scans: 0,
      lastScanAt: null,
      restored: null,
      resumed: null,
      pending: null,
      pendingStore: null,

      add: (printing) =>
        set((state) => {
          const next = new Map(state.rows);
          const existing = state.rows.get(printing.printingId);
          // delete + set keeps insertion order = most recently scanned last.
          next.delete(printing.printingId);
          next.set(printing.printingId, { printing, count: (existing?.count ?? 0) + 1 });
          return { rows: next, scans: state.scans + 1, lastScanAt: Date.now(), resumed: null };
        }),

      remove: (printingId) =>
        set((state) => {
          const existing = state.rows.get(printingId);
          if (!existing) {
            return state;
          }
          const count = existing.count - 1;
          if (count <= 0) {
            const next = new Map(state.rows);
            next.delete(printingId);
            return { rows: next };
          }
          const next = new Map<string, ScanSessionRow>();
          for (const [key, row] of state.rows) {
            next.set(key, key === printingId ? { ...row, count } : row);
          }
          return { rows: next };
        }),

      move: (fromPrintingId, to) =>
        set((state) => {
          const from = state.rows.get(fromPrintingId);
          if (!from || from.count <= 0 || fromPrintingId === to.printingId) {
            return state;
          }
          const fromCount = from.count - 1;
          const next = new Map<string, ScanSessionRow>();
          for (const [key, row] of state.rows) {
            if (key === fromPrintingId) {
              if (fromCount > 0) {
                next.set(key, { ...row, count: fromCount });
              } else if (!state.rows.has(to.printingId)) {
                next.set(to.printingId, { printing: to, count: 1 });
              }
              continue;
            }
            next.set(key, key === to.printingId ? { printing: to, count: row.count + 1 } : row);
          }
          if (!next.has(to.printingId)) {
            next.set(to.printingId, { printing: to, count: 1 });
          }
          return { rows: next };
        }),

      take: (counts) =>
        set((state) => {
          const next = new Map<string, ScanSessionRow>();
          for (const [key, row] of state.rows) {
            const count = row.count - (counts.get(key) ?? 0);
            if (count > 0) {
              next.set(key, { ...row, count });
            }
          }
          return { rows: next };
        }),

      putBack: (rows) =>
        set((state) => {
          const next = new Map(state.rows);
          for (const row of rows) {
            if (row.count <= 0) {
              continue;
            }
            const existing = next.get(row.printing.printingId);
            next.set(row.printing.printingId, {
              printing: existing?.printing ?? row.printing,
              count: (existing?.count ?? 0) + row.count,
            });
          }
          return { rows: next };
        }),

      clear: () => {
        const cleared = [...get().rows.values()];
        set({ rows: new Map(), resumed: null, pending: null, pendingStore: null });
        return cleared;
      },

      setPending: (pending) => set({ pending }),

      clearPending: () => set({ pending: null }),

      setPendingStore: (pendingStore) => set({ pendingStore }),

      restore: (lookupPrinting) => {
        const payload = get().restored;
        if (!payload) {
          return;
        }
        let cards = 0;
        set((state) => {
          const next = new Map<string, ScanSessionRow>();
          for (const persistedRow of payload.rows) {
            const printing = lookupPrinting(persistedRow.printingId);
            if (!printing || persistedRow.count <= 0) {
              continue;
            }
            cards += persistedRow.count;
            next.set(printing.printingId, { printing, count: persistedRow.count });
          }
          // Cards scanned before the restore ran are newer than anything in the
          // payload, so they re-append behind the restored rows.
          for (const [printingId, row] of state.rows) {
            const earlier = next.get(printingId);
            next.delete(printingId);
            next.set(printingId, earlier ? { ...row, count: earlier.count + row.count } : row);
          }
          return {
            rows: next,
            scans: state.scans + payload.scans,
            lastScanAt: state.lastScanAt ?? payload.lastScanAt,
            restored: null,
            pending: state.pending ?? payload.pending,
            pendingStore: state.pendingStore ?? payload.pendingStore,
          };
        });
        set({ resumed: cards === 0 ? null : { cards, lastScanAt: payload.lastScanAt } });
      },

      dismissResumed: () => set({ resumed: null }),

      reset: () =>
        set({
          rows: new Map(),
          scans: 0,
          lastScanAt: null,
          restored: null,
          resumed: null,
          pending: null,
          pendingStore: null,
        }),
    }),
    {
      name: "openrift-scan-session",
      partialize: toPersisted,
      merge: (persisted, current) => {
        const raw = (persisted as Record<string, unknown>) ?? {};
        const rows: PersistedScanRow[] = [];
        if (Array.isArray(raw.rows)) {
          for (const value of raw.rows) {
            const row = readPersistedRow(value);
            if (row) {
              rows.push(row);
            }
          }
        }
        const pending = readPersistedPending(raw.pending);
        const pendingStore = readPersistedPendingStore(raw.pendingStore);
        if (rows.length === 0 && pending === null && pendingStore === null) {
          return current;
        }
        return {
          ...current,
          restored: {
            rows,
            scans: typeof raw.scans === "number" ? raw.scans : rows.length,
            lastScanAt: typeof raw.lastScanAt === "number" ? raw.lastScanAt : null,
            pending,
            pendingStore,
          },
        };
      },
    },
  ),
);
