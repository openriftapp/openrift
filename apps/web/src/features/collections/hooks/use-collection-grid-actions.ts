import { copyHasMetadata } from "@openrift/shared/copy-metadata";
import { clamp } from "@openrift/shared/math";
import type { Printing } from "@openrift/shared/types/catalog";
import { useState } from "react";
import { toast } from "sonner";

import { printingDisplayName } from "@/features/cards/lib/card-meta";
import type { CollectionContextAction } from "@/features/cards/stores/card-row-actions-store";
import {
  useCopyListMemberships,
  useDisposeCopies,
  useMoveCopies,
} from "@/features/collections/hooks/use-copies";
import { useCopiesCollection } from "@/features/collections/hooks/use-copies-collection";
import { useMoveCopiesWithUndo } from "@/features/collections/hooks/use-move-copies-with-undo";
import { copyIdsShareOneCard } from "@/features/collections/lib/collection-grid-items";
import type { StackedEntry } from "@/features/collections/lib/stacked-entry";
import { stackSideForTile } from "@/features/collections/lib/stacked-entry";
import { useCollectionOverlayStore } from "@/features/collections/stores/collection-overlay-store";
import type { useWishEntries } from "@/features/groups/hooks/use-wish-entries";
import { m } from "@/paraglide/messages.js";

export interface LendTarget {
  printing: Printing;
  maxQuantity: number;
}

interface UseCollectionGridActionsParams {
  stacks: StackedEntry[];
  stackByItemId: Map<string, StackedEntry>;
  stacked: boolean;
  inboxId: string | undefined;
  wish: ReturnType<typeof useWishEntries>;
  clearSelection: () => void;
}

export function useCollectionGridActions({
  stacks,
  stackByItemId,
  stacked,
  inboxId,
  wish,
  clearSelection,
}: UseCollectionGridActionsParams) {
  const [moveOpen, setMoveOpen] = useState(false);
  const [disposeOpen, setDisposeOpen] = useState(false);
  const [addToListOpen, setAddToListOpen] = useState(false);
  const [editDetailsOpen, setEditDetailsOpen] = useState(false);
  const [lendTarget, setLendTarget] = useState<LendTarget | null>(null);
  // Copy IDs the Move / Add-to-list / Dispose dialogs operate on, decoupled
  // from `selected` so a browse-mode right-click can target one card without
  // entering select mode.
  const [actionCopyIds, setActionCopyIds] = useState<string[]>([]);
  const [actionSingleCard, setActionSingleCard] = useState(false);
  const [disposeQuantity, setDisposeQuantity] = useState(0);
  const [actionAnnotatedIds, setActionAnnotatedIds] = useState<ReadonlySet<string>>(new Set());
  const moveCopies = useMoveCopies();
  const moveWithUndo = useMoveCopiesWithUndo();
  const disposeCopies = useDisposeCopies();
  const copiesStore = useCopiesCollection();
  const disposeCopyIds = actionCopyIds.slice(0, disposeQuantity);
  const disposeListMemberships = useCopyListMemberships(disposeCopyIds, disposeOpen);
  const disposeAnnotatedCount = disposeCopyIds.filter((copyId) =>
    actionAnnotatedIds.has(copyId),
  ).length;

  const openAction = (action: CollectionContextAction, copyIds: string[]) => {
    setActionCopyIds(copyIds);
    setActionSingleCard(copyIdsShareOneCard(copyIds, stacks));
    if (action === "move") {
      setMoveOpen(true);
    } else if (action === "addToList") {
      setAddToListOpen(true);
    } else if (action === "editDetails") {
      setEditDetailsOpen(true);
    } else {
      const ids = new Set(copyIds);
      setActionAnnotatedIds(
        new Set(
          copiesStore
            ? copiesStore.toArray
                .filter((copy) => ids.has(copy.id) && copyHasMetadata(copy))
                .map((copy) => copy.id)
            : [],
        ),
      );
      setDisposeQuantity(copyIds.length);
      setDisposeOpen(true);
    }
  };

  const moveAndClose = async (toCollectionId: string, quantity: number) => {
    const copyIds = actionCopyIds.slice(0, quantity);
    const moved = await moveWithUndo.move(copyIds, toCollectionId);
    if (!moved) {
      return;
    }
    toast.success(m.collections_toast_moved_cards({ count: copyIds.length }), {
      action: moved.undo,
    });
    clearSelection();
    setMoveOpen(false);
  };

  const handleMove = (toCollectionId: string, quantity: number) => {
    void moveAndClose(toCollectionId, quantity);
  };

  const handleDispose = () => {
    const copyIds = disposeCopyIds;
    disposeCopies.mutate(
      { copyIds },
      {
        onSuccess: () => {
          toast.success(m.collections_toast_removed_cards({ count: copyIds.length }));
          clearSelection();
          setDisposeOpen(false);
        },
      },
    );
  };

  /**
   * Moves the copies member -> inbox through the move pipeline and deliberately writes no trade
   * record: a free pile has no reciprocation.
   */
  const handleTake = (itemId: string, count: number, tilePrinting?: Printing) => {
    const stack = stackByItemId.get(itemId);
    if (!stack || !inboxId) {
      return;
    }
    const availableCopyIds = stacked ? stack.copyIds : [itemId];
    if (availableCopyIds.length === 0) {
      return;
    }
    const initialQuantity = clamp(count, 1, availableCopyIds.length);
    useCollectionOverlayStore.getState().setTakeConfirm({
      printing: tilePrinting ?? stackSideForTile(stack, itemId),
      availableCopyIds,
      initialQuantity,
    });
  };

  const performTake = (quantity: number) => {
    const takeConfirm = useCollectionOverlayStore.getState().takeConfirm;
    if (!takeConfirm || !inboxId) {
      return;
    }
    const { printing, availableCopyIds } = takeConfirm;
    const copyIds = availableCopyIds.slice(0, Math.max(1, quantity));
    const takenQuantity = copyIds.length;
    moveCopies.mutate(
      { copyIds, toCollectionId: inboxId },
      {
        onSuccess: () => {
          toast.success(
            takenQuantity === 1
              ? m.collections_toast_took_one({ name: printingDisplayName(printing) })
              : m.collections_toast_took_many({
                  count: takenQuantity,
                  name: printingDisplayName(printing),
                }),
          );
          useCollectionOverlayStore.getState().setTakeConfirm(null);
          const matches = wish.entriesForCopy(printing);
          if (matches.length > 0) {
            useCollectionOverlayStore
              .getState()
              .setTakeFollowUp({ printing, entries: matches, takenQuantity });
          }
        },
      },
    );
  };

  return {
    moveOpen,
    setMoveOpen,
    disposeOpen,
    setDisposeOpen,
    addToListOpen,
    setAddToListOpen,
    editDetailsOpen,
    setEditDetailsOpen,
    lendTarget,
    setLendTarget,
    actionCopyIds,
    actionSingleCard,
    disposeQuantity,
    setDisposeQuantity,
    disposeListMemberships,
    disposeAnnotatedCount,
    moveIsPending: moveCopies.isPending || moveWithUndo.isPending,
    disposeIsPending: disposeCopies.isPending,
    openAction,
    handleMove,
    handleDispose,
    handleTake,
    performTake,
  };
}

export type CollectionGridActions = ReturnType<typeof useCollectionGridActions>;
