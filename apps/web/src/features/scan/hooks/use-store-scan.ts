import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { v7 as uuidv7 } from "uuid";

import { appendScanJournal } from "@/features/scan/lib/scan-journal";
import { useScanSessionStore } from "@/features/scan/stores/scan-session-store";
import type { StoreScanBatch } from "@/features/stores/lib/store-scan";
import { batchCards, wasRefused } from "@/features/stores/lib/store-scan";
import { m } from "@/paraglide/messages.js";

function currentBatch(slug: string): StoreScanBatch {
  const { pendingStore, rows } = useScanSessionStore.getState();
  if (pendingStore?.slug === slug) {
    return { id: pendingStore.id, rows: pendingStore.rows };
  }
  return {
    id: uuidv7(),
    rows: [...rows.values()].map((row) => ({
      printingId: row.printing.printingId,
      count: row.count,
    })),
  };
}

/** A batch without an answer stays in the session, so the stack is never added a second time. */
export function useStoreScan(slug?: string) {
  const navigate = useNavigate();
  const [batch, setBatch] = useState<StoreScanBatch | null>(null);
  const [isRepeat, setIsRepeat] = useState(false);

  function open() {
    if (slug === undefined) {
      return;
    }
    const next = currentBatch(slug);
    if (next.rows.length === 0) {
      return;
    }
    setBatch(next);
    setIsRepeat(useScanSessionStore.getState().pendingStore?.id === next.id);
  }

  function send() {
    if (batch !== null && slug !== undefined) {
      useScanSessionStore.getState().setPendingStore({ ...batch, slug });
    }
  }

  function fail(error: unknown) {
    if (!wasRefused(error)) {
      setIsRepeat(true);
    } else if (!isRepeat) {
      useScanSessionStore.getState().setPendingStore(null);
    }
  }

  function finish() {
    if (batch === null || slug === undefined) {
      return;
    }
    const count = batchCards(batch);
    const session = useScanSessionStore.getState();
    session.take(new Map(batch.rows.map((row) => [row.printingId, row.count])));
    session.setPendingStore(null);
    session.clearPending();
    session.dismissResumed();
    appendScanJournal({ type: "store-add", batchId: batch.id, cards: count });
    setBatch(null);
    toast.success(m.stores_scan_added({ count }), {
      action: {
        label: m.stores_scan_set_prices(),
        onClick: () => void navigate({ to: "/stores/$slug/cards/edit", params: { slug } }),
      },
    });
  }

  function close() {
    setBatch(null);
  }

  return { batch, open, send, fail, finish, close };
}
