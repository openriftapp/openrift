import type { DeckDetailResponse } from "@openrift/shared/types/api/deck";
import type { Marketplace } from "@openrift/shared/types/pricing";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { DeckCoverPickerDialog } from "@/features/decks/components/deck-cover-dialog";
import { DeckDetailsDialog } from "@/features/decks/components/deck-details-dialog";
import { DeckDraftConflictDialog } from "@/features/decks/components/deck-draft-conflict-dialog";
import { DeckHomeCollectionDialog } from "@/features/decks/components/deck-home-collection-dialog";
import { DeckMissingCardsDialog } from "@/features/decks/components/deck-missing-cards-dialog";
import { DeckPrintDialog } from "@/features/decks/components/deck-print-dialog";
import { DeckQuickAdd } from "@/features/decks/components/deck-quick-add";
import { DeckRenameDialog } from "@/features/decks/components/deck-rename-dialog";
import { DeckImageDialog, DeckShareDialog } from "@/features/decks/components/deck-share-dialog";
import { DeckVariantCreateDialog } from "@/features/decks/components/deck-variant-create-dialog";
import { DeckVariantsDialog } from "@/features/decks/components/deck-variants-dialog";
import { ManageDeckFoldersDialog } from "@/features/decks/components/manage-deck-folders-dialog";
import { useBoxedDecks } from "@/features/decks/hooks/use-boxed-decks";
import type { DeckEditorDialogState } from "@/features/decks/hooks/use-deck-editor-dialogs";
import { useDeleteDeck } from "@/features/decks/hooks/use-decks";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import { deleteLocalDeck } from "@/features/decks/lib/local-decks-collection";
import type { ProxyPrintScope } from "@/features/decks/lib/proxy-print-scope";
import { m } from "@/paraglide/messages.js";
import { useCommandPaletteStore } from "@/stores/command-palette-store";

interface DeckEditorDialogsProps {
  deckId: string;
  deck: DeckDetailResponse["deck"];
  cards: DeckBuilderCard[];
  isLocal: boolean;
  isDirty: boolean;
  ownershipData: DeckOwnershipData | undefined;
  marketplace: Marketplace;
  dialogs: DeckEditorDialogState;
}

export function DeckEditorDialogs({
  deckId,
  deck,
  cards,
  isLocal,
  isDirty,
  ownershipData,
  marketplace,
  dialogs,
}: DeckEditorDialogsProps) {
  const navigate = useNavigate();
  const deleteDeck = useDeleteDeck();
  const boxed = useBoxedDecks({ id: deckId, name: deck.name, collectionId: deck.collectionId });
  const quickAddOpen = useCommandPaletteStore((state) => state.quickAddOpen);
  const setQuickAddOpen = useCommandPaletteStore((state) => state.setQuickAddOpen);
  const { open, setDialogOpen } = dialogs;
  const [proxyScope, setProxyScope] = useState<ProxyPrintScope>("all");

  const handleDelete = () => {
    setDialogOpen("delete", false);
    // A local deck lives only in the store, so it never reaches the server
    // mutation. Both paths land back on the list.
    if (isLocal) {
      deleteLocalDeck(deckId);
      void navigate({ to: "/decks" });
      return;
    }
    // Guard against double-submission: a second confirm while the first delete
    // is still in flight would 404 on the server.
    if (deleteDeck.isPending) {
      return;
    }
    deleteDeck.mutate(deckId, {
      onSuccess: () => {
        void navigate({ to: "/decks" });
      },
    });
  };

  return (
    <>
      {isLocal && (
        <DeckRenameDialog
          deckId={deckId}
          currentName={deck.name}
          open={open.rename}
          onOpenChange={(next) => setDialogOpen("rename", next)}
        />
      )}
      {!isLocal && <DeckDraftConflictDialog deckId={deckId} />}
      {!isLocal && (
        <DeckDetailsDialog
          deckId={deckId}
          currentName={deck.name}
          currentDescription={deck.description ?? null}
          currentLinks={deck.links}
          open={open.details}
          onOpenChange={(next) => setDialogOpen("details", next)}
        />
      )}
      {!isLocal && (
        <DeckHomeCollectionDialog
          deckId={deckId}
          currentCollectionId={deck.collectionId}
          stored={boxed}
          open={open.homeCollection}
          onOpenChange={(next) => setDialogOpen("homeCollection", next)}
        />
      )}
      {!isLocal && (
        <DeckVariantCreateDialog
          deckId={deckId}
          deckName={deck.name}
          open={open.variantCreate}
          onOpenChange={(next) => setDialogOpen("variantCreate", next)}
        />
      )}
      {!isLocal && (
        <DeckVariantsDialog
          deckId={deckId}
          deckName={deck.name}
          open={open.variants}
          onOpenChange={(next) => setDialogOpen("variants", next)}
        />
      )}

      <ConfirmActionDialog
        open={open.delete}
        onOpenChange={(next) => setDialogOpen("delete", next)}
        onConfirm={handleDelete}
        isPending={deleteDeck.isPending}
        title={m.decks_editor_delete_title()}
        description={
          <>
            {m.decks_editor_delete_confirm({ name: deck.name })}{" "}
            {isLocal ? m.decks_editor_delete_local_note() : m.decks_editor_delete_permanent_note()}
            {deck.familyId !== null && ` ${m.decks_editor_delete_variants_note()}`}
          </>
        }
        confirmLabel={m.common_delete()}
      />
      {!isLocal && (
        <DeckShareDialog
          deckId={deckId}
          deckName={deck.name}
          isPublic={deck.isPublic}
          shareToken={deck.shareToken}
          open={open.share}
          onOpenChange={(next) => setDialogOpen("share", next)}
        />
      )}
      {!isLocal && (
        <ManageDeckFoldersDialog
          open={open.folders}
          onOpenChange={(next) => setDialogOpen("folders", next)}
        />
      )}
      {open.image && (
        <DeckImageDialog
          deckId={deckId}
          deckName={deck.name}
          isPublic={deck.isPublic}
          shareToken={deck.shareToken}
          isDirty={isDirty}
          cards={cards}
          open
          onOpenChange={(next) => setDialogOpen("image", next)}
        />
      )}
      {open.proxies && (
        <DeckPrintDialog
          kind="proxies"
          cards={cards}
          ownershipData={ownershipData}
          homeCollectionId={deck.collectionId}
          initialScope={proxyScope}
          open
          onOpenChange={(next) => {
            setDialogOpen("proxies", next);
            if (!next) {
              setProxyScope("all");
            }
          }}
          deckId={deckId}
          deckName={deck.name}
        />
      )}
      {open.registration && (
        <DeckPrintDialog
          kind="registration"
          open
          onOpenChange={(next) => setDialogOpen("registration", next)}
          deckId={deckId}
          deckName={deck.name}
        />
      )}
      {ownershipData && (
        <DeckMissingCardsDialog
          open={open.missing}
          onOpenChange={(next) => setDialogOpen("missing", next)}
          missingCards={ownershipData.missingCards}
          totalMissingValue={ownershipData.missingValue}
          marketplace={marketplace}
          deckName={deck.name}
          onPrintProxies={() => {
            setProxyScope("missing");
            setDialogOpen("proxies", true);
          }}
        />
      )}
      <DeckQuickAdd
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        deckId={deckId}
        format={deck.format}
        cards={cards}
      />
      <DeckCoverPickerDialog
        open={open.cover}
        onOpenChange={(next) => setDialogOpen("cover", next)}
        deckId={deckId}
        cards={cards}
        coverCardId={deck.coverCardId}
        coverFaceId={deck.coverFaceId}
        coverPosition={deck.coverPosition}
      />
    </>
  );
}
