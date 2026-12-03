import type { DeckImportEntry } from "@openrift/shared/deck-code";
import { parseDeckImportData } from "@openrift/shared/deck-codecs/parse";
import { deckCardCount } from "@openrift/shared/deck-rules";
import type { DeckResponse, PublicDeckDetailResponse } from "@openrift/shared/types/api/deck";
import type { DeckFormat, DeckZone } from "@openrift/shared/types/enums";
import { eq, useLiveQuery } from "@tanstack/react-db";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useCards } from "@/features/cards/hooks/use-cards";
import { handleImportFileUpload } from "@/features/collections/lib/import-flow-shared";
import { classifyBucket } from "@/features/collections/lib/import-summary";
import { useCreateDeck, useDeckCardsFor, useSaveDeckCards } from "@/features/decks/hooks/use-decks";
import { useDecksCollection } from "@/features/decks/hooks/use-decks-collections";
import { useLocalDecks } from "@/features/decks/hooks/use-local-decks";
import type { DeckLinkKind } from "@/features/decks/lib/deck-compare-side";
import { queryDeckLink } from "@/features/decks/lib/deck-compare-side";
import { ownDeckDiffCards } from "@/features/decks/lib/deck-compare-sources";
import {
  importOverflowMessage,
  keepCurrentPrintings,
  mergeMatchedEntries,
  defaultImportDeckName,
} from "@/features/decks/lib/deck-import-cards";
import type {
  DeckMatchStatus,
  DeckMatchedEntry,
  ResolvedCard,
} from "@/features/decks/lib/deck-import-matcher";
import { matchDeckEntries } from "@/features/decks/lib/deck-import-matcher";
import type { DeckImportMode } from "@/features/decks/lib/deck-import-modes";
import { detectedFormatLabels } from "@/features/decks/lib/deck-import-modes";
import {
  entriesFromSharedDeck,
  extractDeckFromUrl,
  parseDeckImportAuto,
  sniffDeckImportFormat,
} from "@/features/decks/lib/deck-import-parsers";
import { sortDeckImportEntries } from "@/features/decks/lib/deck-import-preview";
import { resolveReplaceTarget } from "@/features/decks/lib/deck-import-replace";
import { alignDeckLists } from "@/features/decks/lib/deck-side-by-side";
import {
  createLocalDeck,
  setLocalDeckCards,
  updateLocalDeck,
} from "@/features/decks/lib/local-decks-collection";
import { resetDeckDraft } from "@/features/decks/stores/deck-draft-store";
import { useDeckFormatList, useZoneOrder } from "@/hooks/use-enums";
import { useUserId } from "@/hooks/use-session";
import { isNotFoundSentinel } from "@/lib/server-fns/api-error";
import { m } from "@/paraglide/messages.js";

type DeckImportStep = "input" | "preview";

const routeApi = getRouteApi("/_app/decks/import");

export function useDeckImportFlow() {
  const userId = useUserId();
  const {
    replaceDeckId,
    code: prefillCode,
    name: prefillName,
    source: prefillSource,
  } = routeApi.useSearch();
  const { allPrintings, cardsById } = useCards();
  const { zoneOrder, zoneLabels } = useZoneOrder();
  const { formats: deckFormats } = useDeckFormatList();
  const createDeck = useCreateDeck();
  const saveDeckCards = useSaveDeckCards();
  const navigate = useNavigate();

  const localDecks = useLocalDecks();
  const replaceTarget = resolveReplaceTarget(replaceDeckId, Boolean(userId), (id) =>
    localDecks.some((deck) => deck.id === id),
  );
  const decksCollection = useDecksCollection();
  const { data: deckRow } = useLiveQuery({
    query: (q) =>
      replaceTarget.mode === "server" && decksCollection
        ? q
            .from({ row: decksCollection })
            .where(({ row }) => eq(row.deck.id, replaceTarget.deckId))
            .findOne()
        : null,
  });
  // Replace mode keeps the target's own name, format, and format config.
  const replaceTargetDeck =
    replaceTarget.mode === "local"
      ? localDecks.find((deck) => deck.id === replaceTarget.deckId)
      : replaceTarget.mode === "server"
        ? deckRow?.deck
        : undefined;
  const serverTargetCards = useDeckCardsFor(
    replaceTarget.mode === "server" ? [replaceTarget.deckId] : [],
  );
  const replaceTargetCards =
    replaceTarget.mode === "local"
      ? localDecks.find((deck) => deck.id === replaceTarget.deckId)?.cards
      : serverTargetCards;
  const replaceDeckName = replaceTargetDeck?.name;
  const replaceCardsLoading = replaceTarget.mode !== "none" && replaceTargetCards === undefined;
  const isReplaceMode = replaceTarget.mode !== "none";

  const queryClient = useQueryClient();

  const [step, setStep] = useState<DeckImportStep>("input");
  const [rawText, setRawText] = useState("");
  const [importMode, setImportMode] = useState<DeckImportMode>("auto");
  const [deckName, setDeckName] = useState("");
  const [deckFormat, setDeckFormat] = useState<DeckFormat>(deckFormats[0]?.slug ?? "");
  const [matchedEntries, setMatchedEntries] = useState<DeckMatchedEntry[]>([]);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [sourceNote, setSourceNote] = useState<string | null>(null);
  const [isResolvingLink, setIsResolvingLink] = useState(false);
  const [skippedIndices, setSkippedIndices] = useState<Set<number>>(new Set());
  const [expandedValues, setExpandedValues] = useState<string[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [sourceLinkDropped, setSourceLinkDropped] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const sourceLink = sourceLinkDropped || isReplaceMode ? undefined : prefillSource;

  const finishParse = (entries: DeckImportEntry[], warnings: string[]) => {
    setParseWarnings(warnings);

    if (entries.length === 0) {
      return;
    }

    const sorted = sortDeckImportEntries(matchDeckEntries(entries, allPrintings), zoneOrder);
    setMatchedEntries(sorted);
    setSkippedIndices(new Set());

    const nonExact: string[] = [];
    for (const [index, entry] of sorted.entries()) {
      if (entry.status !== "exact") {
        nonExact.push(String(index));
      }
    }
    setExpandedValues(nonExact);

    setStep("preview");
  };

  const resolveDeckLink = async (kind: DeckLinkKind, token: string) => {
    setIsResolvingLink(true);
    // No try/finally: the React Compiler can't yet compile finalizer clauses.
    // The catch never rethrows, so the reset below still runs on both paths.
    let data: PublicDeckDetailResponse | null = null;
    try {
      data = await queryDeckLink(queryClient, kind, token);
    } catch (error) {
      setParseWarnings([
        isNotFoundSentinel(error)
          ? m.decks_import_share_link_gone()
          : m.decks_import_share_link_failed(),
      ]);
    }
    setIsResolvingLink(false);
    if (!data) {
      return;
    }

    if (!isReplaceMode) {
      setDeckName(data.deck.name);
      if (deckFormats.some((format) => format.slug === data.deck.format)) {
        setDeckFormat(data.deck.format);
      }
    }
    if (data.cards.length === 0) {
      setParseWarnings([m.decks_import_shared_deck_empty()]);
      return;
    }
    setSourceNote(m.decks_import_source_shared_link());
    finishParse(entriesFromSharedDeck(data.cards), []);
  };

  const handleParse = async (text: string) => {
    setSourceNote(null);

    // A pasted URL is always resolved as a share link or embedded deck code, never parsed as deck content.
    const urlSniff = extractDeckFromUrl(text);
    if (urlSniff) {
      switch (urlSniff.kind) {
        case "share-token": {
          await resolveDeckLink("share", urlSniff.token);
          return;
        }
        case "meta-token": {
          await resolveDeckLink("meta", urlSniff.token);
          return;
        }
        case "deck-code": {
          setSourceNote(m.decks_import_source_code_in_link());
          const { entries, warnings } = parseDeckImportData(urlSniff.code, "piltover");
          finishParse(entries, warnings);
          return;
        }
        case "url-no-deck": {
          setParseWarnings([m.decks_import_no_deck_in_url()]);
          return;
        }
      }
    }

    const format = importMode === "auto" ? sniffDeckImportFormat(text) : importMode;
    if (importMode === "auto") {
      setSourceNote(m.decks_import_source_detected({ format: detectedFormatLabels()[format] }));
    }
    const { entries, warnings } = parseDeckImportData(text, format);
    finishParse(entries, warnings);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    void handleImportFileUpload(event, fileRef, setRawText, handleParse);
  };

  // ?code=<deck code or URL-encoded text list> auto-parses; no manual Parse click required.
  const autoParsedRef = useRef(false);
  useEffect(() => {
    if (!prefillCode || autoParsedRef.current) {
      return;
    }
    autoParsedRef.current = true;
    setRawText(prefillCode);
    if (prefillName) {
      // oxlint-disable-next-line react/set-state-in-effect -- one-shot URL prefill, guarded by autoParsedRef
      setDeckName(prefillName);
    }
    const { format, entries, warnings } = parseDeckImportAuto(prefillCode);
    setSourceNote(m.decks_import_source_from_link({ format: detectedFormatLabels()[format] }));
    finishParse(entries, warnings);
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies -- one-shot on mount; the ref guard keeps re-runs out
  }, [prefillCode]);

  const handleResolve = (index: number, card: ResolvedCard) => {
    setMatchedEntries((prev) =>
      prev.map((entry, entryIndex) =>
        entryIndex === index
          ? {
              ...entry,
              resolvedCard: card,
              status: "exact" as DeckMatchStatus,
              zone: entry.entry.explicitZone ?? entry.zone,
            }
          : entry,
      ),
    );
  };

  const handleZoneChange = (index: number, zone: DeckZone) => {
    setMatchedEntries((prev) =>
      prev.map((entry, entryIndex) => (entryIndex === index ? { ...entry, zone } : entry)),
    );
  };

  const handleSkip = (index: number) => {
    setSkippedIndices((prev) => new Set([...prev, index]));
  };

  const handleUnskip = (index: number) => {
    setSkippedIndices((prev) => {
      const next = new Set(prev);
      next.delete(index);
      return next;
    });
  };

  const importableEntries = matchedEntries.filter(
    (entry, index) => entry.resolvedCard && !skippedIndices.has(index),
  );
  const { cards: matchedCards, overflow: importOverflow } = mergeMatchedEntries(importableEntries);
  const importCards = replaceTargetCards
    ? keepCurrentPrintings(matchedCards, replaceTargetCards)
    : matchedCards;
  const replaceChanges = replaceTargetCards
    ? alignDeckLists(
        ownDeckDiffCards(replaceTargetCards, cardsById).theirs,
        ownDeckDiffCards(importCards, cardsById).theirs,
      )
    : null;
  const overflowNotice = importOverflowMessage(importOverflow);
  const previewWarnings = overflowNotice ? [...parseWarnings, overflowNotice] : parseWarnings;
  const summaryFormat = replaceTargetDeck?.format ?? deckFormat;
  const summaryFormatConfig = replaceTargetDeck?.formatConfig ?? null;
  const visibleBuckets = matchedEntries
    .filter((_entry, index) => !skippedIndices.has(index))
    .map((entry) => classifyBucket(entry.status, entry.resolvedCard !== null));
  const readyCount = visibleBuckets.filter((bucket) => bucket === "ready").length;
  const toVerifyCount = visibleBuckets.filter((bucket) => bucket === "to-verify").length;
  const needsAttentionCount = visibleBuckets.filter((bucket) => bucket === "need-attention").length;
  const skippedCount = skippedIndices.size;
  const totalCards = deckCardCount(
    importableEntries.map((entry) => ({ zone: entry.zone, quantity: entry.entry.quantity })),
  );

  const executeReplace = () => {
    if (replaceTarget.mode === "none" || replaceCardsLoading) {
      return;
    }
    const targetName = replaceDeckName ?? m.decks_import_fallback_deck_name();
    setIsImporting(true);
    if (replaceTarget.mode === "local") {
      setLocalDeckCards(replaceTarget.deckId, importCards);
      resetDeckDraft(queryClient, "local", replaceTarget.deckId);
      toast.success(m.decks_import_replaced_toast({ name: targetName, count: totalCards }));
      void navigate({ to: "/decks/$deckId", params: { deckId: replaceTarget.deckId } });
      return;
    }
    saveDeckCards.mutate(
      { deckId: replaceTarget.deckId, cards: importCards },
      {
        onSuccess: () => {
          toast.success(m.decks_import_replaced_toast({ name: targetName, count: totalCards }));
          void navigate({ to: "/decks/$deckId", params: { deckId: replaceTarget.deckId } });
        },
        // The failure itself is toasted by the global mutation onError; this
        // handler only releases the importing state.
        onError: () => {
          setIsImporting(false);
        },
      },
    );
  };

  const executeCreate = () => {
    const trimmedName = deckName.trim() || defaultImportDeckName();
    const links = sourceLink ? [{ url: sourceLink }] : undefined;

    setIsImporting(true);

    if (!userId) {
      const localId = createLocalDeck(deckFormat, trimmedName);
      setLocalDeckCards(localId, importCards);
      if (links) {
        updateLocalDeck(localId, { links });
      }
      toast.success(m.decks_import_created_toast({ name: trimmedName, count: totalCards }));
      void navigate({ to: "/decks/$deckId", params: { deckId: localId } });
      return;
    }

    createDeck.mutate(
      { name: trimmedName, format: deckFormat, links },
      {
        onSuccess: (data) => {
          const deck = data as DeckResponse;
          saveDeckCards.mutate(
            { deckId: deck.id, cards: importCards },
            {
              onSuccess: () => {
                toast.success(
                  m.decks_import_created_toast({ name: trimmedName, count: totalCards }),
                );
                void navigate({ to: "/decks/$deckId", params: { deckId: deck.id } });
              },
              onError: () => {
                setIsImporting(false);
              },
            },
          );
        },
        // The failure itself is toasted by the global mutation onError; these
        // handlers only release the importing state.
        onError: () => {
          setIsImporting(false);
        },
      },
    );
  };

  const handleImport = () => {
    if (isReplaceMode) {
      setConfirmReplaceOpen(true);
      return;
    }
    executeCreate();
  };

  return {
    step,
    rawText,
    handleRawTextChange: setRawText,
    importMode,
    handleImportModeChange: setImportMode,
    handleParse,
    handleFileUpload,
    fileRef,
    isResolvingLink,
    parseWarnings,
    matchedEntries,
    allPrintings,
    sourceNote,
    skippedIndices,
    expandedValues,
    handleExpandedValuesChange: setExpandedValues,
    deckName,
    handleDeckNameChange: setDeckName,
    deckFormat,
    handleDeckFormatChange: setDeckFormat,
    deckFormats,
    zoneOrder,
    zoneLabels,
    readyCount,
    toVerifyCount,
    needsAttentionCount,
    importableCount: importableEntries.length,
    skippedCount,
    totalCards,
    importCards,
    previewWarnings,
    summaryFormat,
    summaryFormatConfig,
    isLoggedIn: Boolean(userId),
    isImporting,
    isReplaceMode,
    replaceDeckName,
    replaceChanges,
    replaceCardsLoading,
    sourceLink,
    handleDropSourceLink: () => setSourceLinkDropped(true),
    confirmReplaceOpen,
    handleConfirmReplaceOpenChange: setConfirmReplaceOpen,
    handleResolve,
    handleZoneChange,
    handleSkip,
    handleUnskip,
    handleImport,
    executeReplace,
    handleBack: () => setStep("input"),
  };
}
