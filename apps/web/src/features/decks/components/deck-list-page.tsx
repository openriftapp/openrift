import type { DeckListItemResponse, DeckResponse } from "@openrift/shared/types/api/deck";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon, CircleHelpIcon, PlusIcon, SwordsIcon, UploadIcon } from "lucide-react";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import { useStore } from "zustand";

import { EmptyState } from "@/components/empty-state";
import {
  PAGE_TOP_BAR_STICKY,
  PageTopBar,
  PageTopBarActions,
  PageTopBarPrimaryButton,
  PageTopBarTitle,
} from "@/components/layout/page-top-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cardLinkVariants } from "@/components/ui/card-link";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pressable } from "@/components/ui/pressable";
import { SimpleSelect } from "@/components/ui/simple-select";
import { SelectModeActions } from "@/features/cards/components/select-mode-actions";
import { useCards } from "@/features/cards/hooks/use-cards";
import { usePreferredPrinting } from "@/features/cards/hooks/use-preferred-printing";
import { useDeckFolders } from "@/features/decks/hooks/use-deck-folders";
import { useDeckListFilters } from "@/features/decks/hooks/use-deck-list-filters";
import { useDeckSelectionLifecycle } from "@/features/decks/hooks/use-deck-selection-lifecycle";
import { useCreateDeck, useDeckList, useSaveDeckCards } from "@/features/decks/hooks/use-decks";
import { useLocalDecks } from "@/features/decks/hooks/use-local-decks";
import { useRuleCardJudge } from "@/features/decks/hooks/use-rule-card-judge";
import type { CollapsedDeckEntry, DeckGridEntry } from "@/features/decks/lib/deck-family";
import { collapseFamilies, withVariantPanels } from "@/features/decks/lib/deck-family";
import type { DeckListItemWithNames } from "@/features/decks/lib/deck-list-utils";
import {
  availableDomainsFrom,
  deckListEnrichment,
  enrichItem,
  filterAvailabilityFrom,
  filterCountsFrom,
  filterDecks,
  groupDecks,
  partitionByArchived,
  sortDecks,
} from "@/features/decks/lib/deck-list-utils";
import { localDeckToListItem } from "@/features/decks/lib/local-deck-list-item";
import { createLocalDeck, setLocalDeckCards } from "@/features/decks/lib/local-decks-collection";
import {
  buildSampleDeckCards,
  SAMPLE_DECK_FORMAT,
  sampleDeckKeyCards,
  sampleDeckName,
} from "@/features/decks/lib/sample-deck";
import {
  useDeckListPrefsStore,
  useDeckListViewPrefs,
} from "@/features/decks/stores/deck-list-prefs-store";
import {
  DeckSelectionStoreContext,
  useOwnDeckSelectionStore,
} from "@/features/decks/stores/deck-selection-store";
import { useDeckFormatList, useEnumOrders } from "@/hooks/use-enums";
import { useHeaderHeight } from "@/hooks/use-header-height";
import { useHydrated } from "@/hooks/use-hydrated";
import { useMeasuredHeight } from "@/hooks/use-measured-height";
import { useUserId } from "@/hooks/use-session";
import { cn, PAGE_WIDTH, PAGE_PADDING_NO_TOP } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

import { ClaimLocalDecksPrompt } from "./claim-local-decks-prompt";
import { DeckFamilyHeaderRow, DeckListRow } from "./deck-list-row";
import { DeckListToolbar } from "./deck-list-toolbar";
import { DeckSelectionBar } from "./deck-selection-bar";
import { DeckTile, FannedPreview } from "./deck-tile";
import { DeckVariantsPanel } from "./deck-variants-panel";
import { LocalDeckSaveBanner, LocalDeckSaveNote } from "./local-save-hint";

function CreateDeckDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const userId = useUserId();
  const createDeck = useCreateDeck();
  const { formats } = useDeckFormatList();
  const [name, setName] = useState<string>(m.decks_list_new_deck_default_name());
  const [format, setFormat] = useState<string>(formats[0]?.slug ?? "");

  const handleCreate = () => {
    if (!userId) {
      const localId = createLocalDeck(format, name);
      void navigate({ to: "/decks/$deckId", params: { deckId: localId } });
      onOpenChange(false);
      return;
    }
    createDeck.mutate(
      { name, format },
      {
        onSuccess: (data) => {
          const deck = data as DeckResponse;
          void navigate({ to: "/decks/$deckId", params: { deckId: deck.id } });
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogForm onSubmit={handleCreate}>
          <DialogHeader>
            <DialogTitle>{m.decks_list_new_deck_title()}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="deck-name">{m.common_name()}</Label>
              <Input
                id="deck-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                // oxlint-disable-next-line jsx-a11y/no-autofocus -- dialog input should auto-focus for quick interaction
                autoFocus
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="deck-format">{m.decks_list_format_label()}</Label>
              <SimpleSelect
                id="deck-format"
                items={formats.map((entry) => ({ value: entry.slug, label: entry.label }))}
                value={format}
                onChange={setFormat}
                className="w-full"
              />
            </div>
            <Link
              to="/help/$slug"
              params={{ slug: "deck-building" }}
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5"
            >
              <CircleHelpIcon className="size-3.5" />
              {m.decks_list_new_to_deck_building()}
            </Link>
            {!userId && <LocalDeckSaveNote />}
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!name.trim()} pending={createDeck.isPending}>
              {m.common_create()}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}

function useEnrichedItems(items: DeckListItemResponse[]): DeckListItemWithNames[] {
  const { getPreferredPrinting } = usePreferredPrinting();
  return items.map((item) => {
    const legendCard = item.legendCardId
      ? getPreferredPrinting(item.legendCardId)?.card
      : undefined;
    const championCard = item.championCardId
      ? getPreferredPrinting(item.championCardId)?.card
      : undefined;
    return enrichItem(item, deckListEnrichment(legendCard, championCard));
  });
}

function GroupHeader({ label, count }: { label: string; count: number }) {
  if (label === "") {
    return null;
  }
  return (
    <div className="text-muted-foreground mb-2 flex items-center gap-2 text-sm font-medium">
      <span>{label}</span>
      <span className="text-xs tabular-nums">({count})</span>
    </div>
  );
}

export function DeckListPage() {
  // Non-suspense: a logged-out visitor has no decks store to suspend on.
  const userId = useUserId();
  const serverItems = useDeckList() ?? [];

  const hydrated = useHydrated();
  const localDecks = useLocalDecks();
  const { cardsById, allPrintings } = useCards();
  const { getPreferredFrontImage } = usePreferredPrinting();
  const navigate = useNavigate();
  const createDeck = useCreateDeck();
  const saveDeckCards = useSaveDeckCards();
  const [creatingSample, setCreatingSample] = useState(false);
  const { orders, labels } = useEnumOrders();
  const judge = useRuleCardJudge();
  const localItems: DeckListItemResponse[] =
    hydrated && localDecks.length > 0
      ? localDecks.map((deck) =>
          localDeckToListItem(deck, {
            cardsById,
            cardTypeOrder: orders.cardTypes,
            domainOrder: orders.domains,
            judge,
          }),
        )
      : [];

  // A claim reuses the local deck's id, so both rows exist until the local one is cleared.
  const serverIds = new Set(serverItems.map((item) => item.deck.id));
  const deckItems: DeckListItemResponse[] = [
    ...localItems.filter((item) => !serverIds.has(item.deck.id)),
    ...serverItems,
  ];
  const [createOpen, setCreateOpen] = useState(false);
  const selection = useOwnDeckSelectionStore();
  const selectMode = useStore(selection, (state) => state.selectMode);
  const selectedIds = useStore(selection, (state) => state.selected);
  const setSelectMode = useStore(selection, (state) => state.setSelectMode);
  const toggleStack = useStore(selection, (state) => state.toggleStack);
  const clearSelection = useStore(selection, (state) => state.clearSelection);
  const resetSelection = useStore(selection, (state) => state.resetSelection);
  useDeckSelectionLifecycle(selection);

  const sampleCards =
    deckItems.length === 0 || creatingSample ? buildSampleDeckCards(allPrintings) : null;
  const sampleKeyCards = sampleCards ? sampleDeckKeyCards(sampleCards) : null;
  const sampleLegendImage = sampleKeyCards?.legend
    ? (getPreferredFrontImage(
        sampleKeyCards.legend.cardId,
        sampleKeyCards.legend.preferredPrintingId,
      ) ?? null)
    : null;
  const sampleChampionImage = sampleKeyCards?.champion
    ? (getPreferredFrontImage(
        sampleKeyCards.champion.cardId,
        sampleKeyCards.champion.preferredPrintingId,
      ) ?? null)
    : null;

  function handleTrySample() {
    const cards = sampleCards;
    if (!cards) {
      toast.error(m.decks_list_sample_load_failed());
      return;
    }
    // Without this, the list flashes in before navigation to the new deck completes.
    setCreatingSample(true);
    if (!userId) {
      const localId = createLocalDeck(SAMPLE_DECK_FORMAT, sampleDeckName());
      setLocalDeckCards(localId, cards);
      void navigate({ to: "/decks/$deckId", params: { deckId: localId } });
      return;
    }
    createDeck.mutate(
      { name: sampleDeckName(), format: SAMPLE_DECK_FORMAT },
      {
        onSuccess: (data) => {
          const deck = data as DeckResponse;
          saveDeckCards.mutate(
            { deckId: deck.id, cards },
            {
              onSuccess: () => {
                void navigate({ to: "/decks/$deckId", params: { deckId: deck.id } });
              },
              onError: () => {
                setCreatingSample(false);
              },
            },
          );
        },
        onError: () => {
          setCreatingSample(false);
        },
      },
    );
  }
  // -1px: the title bar tucks 1px under the header via PAGE_TOP_BAR_STICKY.
  const [titleSlot, setTitleSlot] = useState<HTMLDivElement | null>(null);
  const titleHeight = useMeasuredHeight(titleSlot);
  const toolbarOffset = useHeaderHeight() + titleHeight - 1;

  const {
    search,
    formats,
    formatsExclude,
    validity,
    drafts,
    domains,
    domainsExclude,
    folders,
    foldersExclude,
    showArchived,
  } = useDeckListFilters();
  const { sortField, sortDir, groupBy, groupDir } = useDeckListViewPrefs();
  const density = useDeckListPrefsStore((state) => state.density);
  const { labels: formatLabels } = useDeckFormatList();
  // Folders are server-side and per-user: a signed-out list has none.
  const { data: deckFolders } = useDeckFolders();
  const folderList = userId ? (deckFolders ?? []) : [];
  const folderLabels = Object.fromEntries(folderList.map((folder) => [folder.id, folder.name]));

  const enriched = useEnrichedItems(deckItems);
  // Availability is computed pre-filter so a chip group doesn't disappear
  // just because the user filtered everything out.
  const availableDomains = availableDomainsFrom(enriched);
  const availability = filterAvailabilityFrom(enriched);
  const visible = partitionByArchived(enriched, showArchived);
  const activeFilters = {
    search,
    formats,
    formatsExclude,
    validity,
    drafts,
    domains,
    domainsExclude,
    folders,
    foldersExclude,
  };
  const filtered = filterDecks(visible, activeFilters);
  const counts = filterCountsFrom(visible, activeFilters);
  const sorted = sortDecks(filtered, sortField, sortDir);
  const groups = groupDecks(sorted, groupBy, groupDir, {
    domains: labels.domains,
    formats: formatLabels,
    folders: folderLabels,
  });

  const containerClass =
    density === "grid"
      ? // Dense flow backfills the cells beside an expanded front, so its
        // full-width variants panel lands under the front's whole row.
        "grid grid-flow-row-dense grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      : "flex flex-col gap-1.5";

  const [expandedFamilies, setExpandedFamilies] = useState<ReadonlySet<string>>(new Set());
  const toggleFamily = (familyId: string) => {
    setExpandedFamilies((previous) => {
      const next = new Set(previous);
      if (!next.delete(familyId)) {
        next.add(familyId);
      }
      return next;
    });
  };

  const renderGridEntry = (entry: DeckGridEntry<DeckListItemWithNames>) =>
    entry.kind === "variants" ? (
      <DeckVariantsPanel
        key={`variants-${entry.familyId}`}
        items={entry.items}
        folderLabels={folderLabels}
      />
    ) : (
      <DeckTile
        key={entry.entry.item.deck.id}
        item={entry.entry.item}
        folderLabels={folderLabels}
        family={entry.entry.family}
        onToggleFamily={toggleFamily}
      />
    );

  const renderedGroups = groups.map((group) => ({
    group,
    entries: collapseFamilies(group.items, expandedFamilies),
  }));
  const localIds = new Set(localItems.map((item) => item.deck.id));
  const selectableItems = renderedGroups
    .flatMap(({ entries }) => entries.map((entry) => entry.item))
    .filter((item) => !localIds.has(item.deck.id));
  const selectedItems = selectableItems.filter((item) => selectedIds.has(item.deck.id));
  const canSelect = Boolean(userId) && selectableItems.length > 0;

  const renderRow = ({ item, family }: CollapsedDeckEntry<DeckListItemWithNames>) => {
    const row = (
      <DeckListRow
        key={item.deck.id}
        item={item}
        folderLabels={folderLabels}
        family={family}
        onToggleFamily={toggleFamily}
      />
    );
    if (family?.role !== "front" || !family.expanded || family.memberCount < 2) {
      return row;
    }
    return (
      <Fragment key={item.deck.id}>
        <DeckFamilyHeaderRow family={family} item={item} onToggleFamily={toggleFamily} />
        <DeckListRow
          item={item}
          folderLabels={folderLabels}
          family={{ ...family, role: "member" }}
          showPrimary
        />
      </Fragment>
    );
  };

  return (
    <DeckSelectionStoreContext value={selection}>
      <div className={`${PAGE_WIDTH.full} ${PAGE_PADDING_NO_TOP}`}>
        {/* mx-safe-neg, not -mx-3: must cancel the same px-safe amount as the gutter. */}
        <div ref={setTitleSlot} className={cn(PAGE_TOP_BAR_STICKY, "mx-safe-neg")}>
          <PageTopBar>
            <PageTopBarTitle>{m.decks_list_title()}</PageTopBarTitle>
            <PageTopBarActions>
              {!selectMode && (
                <>
                  <Link
                    to="/help/$slug"
                    params={{ slug: "deck-building" }}
                    aria-label={m.decks_list_help_aria()}
                    className={buttonVariants({ variant: "ghost", size: "icon" })}
                  >
                    <CircleHelpIcon className="size-4" />
                  </Link>
                  <Link to="/decks/import" className={buttonVariants({ variant: "ghost" })}>
                    <UploadIcon className="size-4" />
                    {m.decks_list_import()}
                  </Link>
                </>
              )}
              {(canSelect || selectMode) && (
                <SelectModeActions
                  mode={selectMode ? "select" : "browse"}
                  enterLabel={m.decks_list_select()}
                  isAllSelected={
                    selectedItems.length > 0 && selectedItems.length === selectableItems.length
                  }
                  hasSelectableItems={canSelect}
                  onEnterSelect={() => setSelectMode(true)}
                  onExitSelect={resetSelection}
                  onSelectAll={() => toggleStack(selectableItems.map((item) => item.deck.id))}
                />
              )}
              {!selectMode && (
                <PageTopBarPrimaryButton onClick={() => setCreateOpen(true)}>
                  <PlusIcon className="size-4" />
                  {m.decks_list_new_deck()}
                </PageTopBarPrimaryButton>
              )}
            </PageTopBarActions>
          </PageTopBar>
        </div>

        {!userId && localItems.length > 0 && <LocalDeckSaveBanner className="mb-3" />}

        {deckItems.length === 0 || creatingSample ? (
          <EmptyState
            className="py-16"
            icon={SwordsIcon}
            title={m.decks_list_empty_title()}
            description={
              <>
                {m.decks_list_empty_description()}{" "}
                <Link to="/help/$slug" params={{ slug: "deck-building" }}>
                  {m.decks_list_empty_learn_link()}
                </Link>
              </>
            }
          >
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => setCreateOpen(true)}>
                <PlusIcon />
                {m.decks_list_create_first()}
              </Button>
              <Link to="/decks/import" className={buttonVariants({ variant: "ghost" })}>
                <UploadIcon />
                {m.decks_list_import_a_deck()}
              </Link>
            </div>
            {sampleCards && sampleLegendImage && (
              <Pressable
                onClick={handleTrySample}
                disabled={creatingSample}
                className="mt-6 block w-full max-w-xs disabled:pointer-events-none disabled:opacity-60"
              >
                <span className="text-muted-foreground mb-2 block text-center text-sm">
                  {m.decks_list_sample_lead()}
                </span>
                <Card className={cn(cardLinkVariants(), "gap-0 py-0")}>
                  <FannedPreview
                    legendImage={sampleLegendImage}
                    championImage={sampleChampionImage}
                  />
                  <span className="flex items-center justify-between gap-3 p-3">
                    <span className="flex flex-col">
                      <span className="font-medium">{sampleDeckName()}</span>
                      <span className="text-muted-foreground text-xs">
                        {creatingSample
                          ? m.decks_list_sample_opening()
                          : m.decks_list_sample_ready()}
                      </span>
                    </span>
                    <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" />
                  </span>
                </Card>
              </Pressable>
            )}
          </EmptyState>
        ) : (
          <div className="flex flex-col">
            <div
              // No pt: the title bar's pb-3 already provides the gap. z-30 keeps this
              // co-planar with the title bar so the search input's focus ring isn't clipped.
              className="bg-background/80 mx-safe-neg px-safe sticky z-30 pb-3 backdrop-blur-lg sm:rounded-b-lg"
              style={{ top: toolbarOffset }}
            >
              <DeckListToolbar
                availableDomains={availableDomains}
                availability={availability}
                counts={counts}
                folders={folderList}
                totalCount={visible.length}
                filteredCount={filtered.length}
              />
            </div>

            {sorted.length === 0 ? (
              <Empty className="py-12">
                <EmptyHeader>
                  <EmptyDescription>{m.decks_list_no_matches()}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-8 pt-3">
                {renderedGroups.map(({ group, entries }) => (
                  <div key={group.key}>
                    <GroupHeader label={group.label} count={group.items.length} />
                    <div className={containerClass}>
                      {density === "grid"
                        ? withVariantPanels(entries).map((entry) => renderGridEntry(entry))
                        : entries.map((entry) => renderRow(entry))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {selectMode && (
          <DeckSelectionBar items={selectedItems} folders={folderList} onClear={clearSelection} />
        )}
        <CreateDeckDialog open={createOpen} onOpenChange={setCreateOpen} />
        <ClaimLocalDecksPrompt />
      </div>
    </DeckSelectionStoreContext>
  );
}
