import { legendDisplayName } from "@openrift/shared/card-name";
import { getOrientation } from "@openrift/shared/card-orientation";
import type { CollectionResponse } from "@openrift/shared/types/api/collection";
import type { Printing } from "@openrift/shared/types/catalog";
import { getRouteApi, useMatch, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { SignInRequiredDialog } from "@/components/layout/nav-items";
import { CardDetailOverlayProvider } from "@/features/cards/components/card-detail-opener";
import { useCards } from "@/features/cards/hooks/use-cards";
import { TakeWishlistFollowUpDialog } from "@/features/collections/components/take-wishlist-followup-dialog";
import { useCollections } from "@/features/collections/hooks/use-collections";
import { ScanChrome } from "@/features/scan/components/scan-chrome";
import { ScanClearDialog } from "@/features/scan/components/scan-clear-dialog";
import { ScanControls } from "@/features/scan/components/scan-controls";
import type { ScanFlight } from "@/features/scan/components/scan-flight-layer";
import { ScanFlightLayer } from "@/features/scan/components/scan-flight-layer";
import { ScanIdentifySheet } from "@/features/scan/components/scan-identify-sheet";
import { ScanNotices } from "@/features/scan/components/scan-notices";
import { ScanPrintingPicker } from "@/features/scan/components/scan-printing-picker";
import { ScanResumeCallout } from "@/features/scan/components/scan-resume-callout";
import { ScanSessionTray } from "@/features/scan/components/scan-session-tray";
import { ScanStage } from "@/features/scan/components/scan-stage";
import { ScanTopBar } from "@/features/scan/components/scan-top-bar";
import { ScanViewfinder } from "@/features/scan/components/scan-viewfinder";
import { useCardScanner } from "@/features/scan/hooks/use-card-scanner";
import { useScanAdd } from "@/features/scan/hooks/use-scan-add";
import { useScanAimIdentify } from "@/features/scan/hooks/use-scan-aim-identify";
import { useScanClear } from "@/features/scan/hooks/use-scan-clear";
import { useScanEngine } from "@/features/scan/hooks/use-scan-engine";
import { useScanIdentify } from "@/features/scan/hooks/use-scan-identify";
import { useScanLayout } from "@/features/scan/hooks/use-scan-layout";
import { useScanServing } from "@/features/scan/hooks/use-scan-serving";
import { useScanSessionRestore } from "@/features/scan/hooks/use-scan-session-restore";
import { useScanSwap } from "@/features/scan/hooks/use-scan-swap";
import { useStoreScan } from "@/features/scan/hooks/use-store-scan";
import { ghostConfidence } from "@/features/scan/lib/scan-confidence";
import { playLockTick } from "@/features/scan/lib/scan-feedback";
import { guideRectIn, snapshotVideoRect } from "@/features/scan/lib/scan-flight";
import type { IdentifyCandidate } from "@/features/scan/lib/scan-identify";
import { scanKeyName } from "@/features/scan/lib/scan-identify";
import { appendScanJournal } from "@/features/scan/lib/scan-journal";
import { ANY_LANGUAGE, scanLanguageItems } from "@/features/scan/lib/scan-language-items";
import type { BoardReadCard, LockedCard } from "@/features/scan/lib/scan-locks";
import type { PickerRequest } from "@/features/scan/lib/scan-resolve";
import {
  buildScanPrintingIndex,
  printingsByCardId,
  resolveBoardRead,
  resolveLock,
} from "@/features/scan/lib/scan-resolve";
import { describeLastScan, shouldPromptResume } from "@/features/scan/lib/scan-resume";
import type { ScannerMode, ScannerSettings } from "@/features/scan/lib/scan-session";
import { DEFAULT_SCANNER_SETTINGS } from "@/features/scan/lib/scan-session";
import { videoLayoutBox } from "@/features/scan/lib/scan-zoom";
import { useScanPrefsStore } from "@/features/scan/stores/scan-prefs-store";
import type { ScanSessionRow } from "@/features/scan/stores/scan-session-store";
import { useScanSessionStore } from "@/features/scan/stores/scan-session-store";
import { StoreScanDialog } from "@/features/stores/components/store-scan-dialog";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import { useEffectiveLanguageOrder } from "@/hooks/use-effective-language-order";
import { useLanguageLabels, useLanguageList } from "@/hooks/use-enums";
import { useHydrated } from "@/hooks/use-hydrated";
import { useUserId } from "@/hooks/use-session";
import { m } from "@/paraglide/messages.js";

function recordScanned(printing: Printing): void {
  useScanSessionStore.getState().add(printing);
  appendScanJournal({ type: "scan", printingId: printing.printingId });
}

const routeApi = getRouteApi("/_app/scan");

const NO_COLLECTIONS: CollectionResponse[] = [];

const CAMERA_PATH = "/scan/camera";

declare module "@tanstack/react-router" {
  interface HistoryState {
    scanCameraEntry?: true;
  }
}

export function ScanPage() {
  const userId = useUserId();
  const storeSlug = routeApi.useSearch({ select: (search) => search.store });
  return userId ? (
    <SignedInScanPage storeSlug={storeSlug} />
  ) : (
    <ScanPageBody collections={NO_COLLECTIONS} signedIn={false} storeSlug={storeSlug} />
  );
}

function SignedInScanPage({ storeSlug }: { storeSlug?: string }) {
  const { data: collections } = useCollections();
  return <ScanPageBody collections={collections} signedIn storeSlug={storeSlug} />;
}

function ScanPageBody({
  collections,
  signedIn,
  storeSlug,
}: {
  collections: CollectionResponse[];
  signedIn: boolean;
  storeSlug?: string;
}) {
  const { allPrintings } = useCards();
  const [signInOpen, setSignInOpen] = useState(false);

  const muted = useScanPrefsStore((state) => state.muted);
  const setMuted = useScanPrefsStore((state) => state.setMuted);
  const destinationId = useScanPrefsStore((state) => state.destinationCollectionId);
  const setDestinationId = useScanPrefsStore((state) => state.setDestinationCollectionId);
  const cardLanguage = useScanPrefsStore((state) => state.cardLanguage);
  const setCardLanguage = useScanPrefsStore((state) => state.setCardLanguage);
  const tapToScan = useScanPrefsStore((state) => state.tapToScan);
  const zoom = useScanPrefsStore((state) => state.zoom);
  const setZoom = useScanPrefsStore((state) => state.setZoom);
  const setTapToScan = useScanPrefsStore((state) => state.setTapToScan);
  const languageLabels = useLanguageLabels();
  const preferredLanguages = useEffectiveLanguageOrder();
  const catalogLanguages = useLanguageList().map((language) => language.code);

  const destination =
    collections.find((collection) => collection.id === destinationId) ??
    collections.find((collection) => collection.isInbox) ??
    collections[0] ??
    null;

  const languageItems = scanLanguageItems(allPrintings, cardLanguage, languageLabels, [
    ...preferredLanguages,
    ...catalogLanguages,
  ]);

  useScanSessionRestore(allPrintings);

  const resumed = useScanSessionStore((state) => state.resumed);
  const resumeNotice =
    resumed !== null && shouldPromptResume(resumed.lastScanAt)
      ? { cards: resumed.cards, when: describeLastScan(resumed.lastScanAt) }
      : null;

  const [settings, setSettings] = useState<ScannerSettings>(DEFAULT_SCANNER_SETTINGS);
  // Null until hydration: reading navigator during SSR would mismatch server/client markup.
  const hydrated = useHydrated();
  const cameraAvailable = hydrated ? navigator.mediaDevices?.getUserMedia !== undefined : null;

  const serving = useScanServing();
  const engine = useScanEngine(serving.assets);
  const {
    bank,
    engineReady,
    slowDevice: deviceTooSlow,
    progress: engineProgress,
    loadError: engineLoadError,
  } = engine;
  const unavailable = serving.status === "unavailable" || engineLoadError !== null;

  const index = bank ? buildScanPrintingIndex(allPrintings, bank) : null;
  const printingsByCard = printingsByCardId(allPrintings);

  const [pickerQueue, setPickerQueue] = useState<PickerRequest[]>([]);

  const [flights, setFlights] = useState<ScanFlight[]>([]);
  const flightSeqRef = useRef(0);

  const [detailOpen, setDetailOpen] = useState(false);
  const {
    batch: storeBatch,
    open: openStoreDialog,
    send: sendStoreBatch,
    fail: failStoreBatch,
    finish: finishStoreBatch,
    close: closeStoreDialog,
  } = useStoreScan(storeSlug);
  const isHeld = detailOpen || storeBatch !== null;

  /**
   * Decoration only: a missing video, unmeasurable box, or tainted canvas
   * just means no flight, never a failed add.
   */
  function launchFlight() {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    const box = videoLayoutBox(video);
    const guide = guideRectIn(box);
    const image = snapshotVideoRect(video, guide);
    if (image === null) {
      return;
    }
    flightSeqRef.current += 1;
    const flight: ScanFlight = {
      id: `flight-${flightSeqRef.current}`,
      image,
      source: {
        x: box.left + guide.x,
        y: box.top + guide.y,
        width: guide.width,
        height: guide.height,
      },
    };
    setFlights((current) => [...current, flight]);
  }

  function notInCatalog(key: string) {
    const name = index && bank ? scanKeyName(index, bank.labels, key) : null;
    toast.error(
      name === null ? m.scan_page_not_in_catalog_unnamed() : m.scan_page_not_in_catalog({ name }),
    );
  }

  function handleLock(lock: Pick<LockedCard, "key" | "artKey" | "resolved">) {
    // With auto-scan, a card left in the guide would keep counting behind the dialog.
    if (isHeld) {
      return;
    }
    if (!index) {
      return;
    }
    const resolution = resolveLock(lock, index, cardLanguage ?? undefined);
    if (resolution.kind === "unknown") {
      notInCatalog(lock.key);
      return;
    }
    if (!muted) {
      playLockTick();
    }
    if (resolution.kind === "picker") {
      setPickerQueue((queue) => [
        ...queue,
        { artKey: lock.artKey, candidates: resolution.candidates },
      ]);
      return;
    }
    // Must run before the card leaves the guide.
    launchFlight();
    recordScanned(resolution.printing);
  }

  function handleBoardRead(cards: BoardReadCard[]) {
    if (isHeld || !index || !bank) {
      return;
    }
    const { artKeys } = bank;
    const result = resolveBoardRead(
      cards,
      index,
      (key) => artKeys.get(key) ?? key,
      cardLanguage ?? undefined,
    );
    if (!muted && (result.added.length > 0 || result.pickers.length > 0)) {
      playLockTick();
    }
    for (const printing of result.added) {
      recordScanned(printing);
    }
    if (result.pickers.length > 0) {
      setPickerQueue((queue) => [...queue, ...result.pickers]);
    }
    if (result.added.length > 0) {
      toast.success(m.scan_page_board_added({ count: result.added.length }));
    }
    for (const key of result.unknownKeys) {
      notInCatalog(key);
    }
  }

  function handleFlightEnd(id: string) {
    setFlights((current) => current.filter((flight) => flight.id !== id));
  }

  function handleLockResolved(update: { artKey: string; key: string; label: string }) {
    // The engine settled a pending pick on its own; a second queued copy of
    // the same artwork still needs its own answer, hence find() not filter().
    if (!index) {
      return;
    }
    const entry = pickerQueue.find((queued) => queued.artKey === update.artKey);
    if (!entry) {
      return;
    }
    const resolution = resolveLock(
      { key: update.key, artKey: update.artKey, resolved: true },
      index,
      cardLanguage ?? undefined,
    );
    if (resolution.kind !== "auto") {
      return;
    }
    setPickerQueue((queue) => queue.filter((queued) => queued !== entry));
    toast.success(m.scan_page_recognised({ name: legendDisplayName(resolution.printing.card) }));
    recordScanned(resolution.printing);
  }

  // Destructured before any JSX: member access on the hook's return object
  // during render makes the React Compiler bail with a refs-during-render error.
  const {
    videoRef,
    overlayRef,
    active,
    error: scanError,
    readout,
    start,
    stop,
    capture,
    identifyNow,
    unidentified,
    dismissUnidentified,
  } = useCardScanner(
    engine,
    { ...settings, zoom },
    {
      onLock: handleLock,
      onLockResolved: handleLockResolved,
      onBoardRead: handleBoardRead,
    },
  );

  const ready = bank !== null && engineReady;

  let mode: ScannerMode = "single";
  if (deviceTooSlow || tapToScan) {
    mode = "capture";
  }
  if (settings.mode !== mode) {
    setSettings((previous) => ({ ...previous, mode }));
  }
  if (settings.paused !== isHeld) {
    setSettings((previous) => ({ ...previous, paused: isHeld }));
  }

  function addSearchedPrinting(printing: Printing) {
    if (!muted) {
      playLockTick();
    }
    recordScanned(printing);
  }

  function lockCandidate(candidate: IdentifyCandidate) {
    handleLock({
      key: candidate.key,
      artKey: candidate.artKey,
      resolved: false,
    });
  }

  const {
    open: identifyOpen,
    snapshot: identifySnapshot,
    pending: identifyPending,
    failed: identifyFailed,
    candidates: identifyCandidates,
    run: handleIdentifyNow,
    dismiss: handleIdentifyDismiss,
    pick: handleIdentifyPick,
    pickPrinting: handleIdentifyPickPrinting,
    answerMissed: handleIdentifyMissed,
  } = useScanIdentify({
    bank,
    index,
    identifyNow,
    unidentified,
    dismissUnidentified,
    onPick: lockCandidate,
    onPickPrinting: addSearchedPrinting,
  });

  useScanAimIdentify({ active, blocked: identifyOpen, readout, onIdentify: handleIdentifyNow });

  // readout.aim.key is a bank image id; byImageId resolves it only to check orientation.
  const ghostImageId = active && !identifyOpen ? (readout.aim?.key ?? null) : null;
  const ghostPrinting = ghostImageId ? index?.byImageId.get(ghostImageId)?.[0] : undefined;
  const ghostLandscape =
    ghostPrinting !== undefined && getOrientation(ghostPrinting.card.types) === "landscape";

  function handlePick(printing: Printing) {
    setPickerQueue((queue) => queue.slice(1));
    if (!muted) {
      playLockTick();
    }
    recordScanned(printing);
  }

  function handlePickerDismiss() {
    setPickerQueue((queue) => queue.slice(1));
  }

  function handleAddOne(row: ScanSessionRow) {
    recordScanned(row.printing);
  }

  function handleRemoveOne(row: ScanSessionRow) {
    useScanSessionStore.getState().remove(row.printing.printingId);
  }

  const { adding, failedCount, resetFailedCount, addAll, followUp, dismissFollowUp } =
    useScanAdd(collections);

  const {
    confirmCount: clearConfirmCount,
    request: handleClear,
    clearNow: handleClearNow,
    cancelConfirm: handleClearCancel,
  } = useScanClear(resetFailedCount);

  function handleAddAllToDestination() {
    if (!signedIn) {
      setSignInOpen(true);
      return;
    }
    if (storeSlug !== undefined) {
      openStoreDialog();
      return;
    }
    if (destination) {
      void addAll(destination.id);
    }
  }

  function handlePickDestination(collectionId: string) {
    setDestinationId(collectionId);
    void addAll(collectionId);
  }

  const {
    row: swapRow,
    request: swapRequest,
    select: handleChangePrinting,
    pick: handleSwapPick,
    dismiss: handleSwapDismiss,
  } = useScanSwap(printingsByCard);

  const cameraScreen =
    useMatch({ from: "/_app/scan/camera", shouldThrow: false, select: () => true }) === true;
  const viewportLayout = useScanLayout();
  const layout = cameraScreen && viewportLayout === "boxed" ? "portrait" : viewportLayout;
  const immersive = layout !== "boxed";
  const navigate = useNavigate();
  const router = useRouter();

  const onLeaveCameraScreen = useEffectEvent(() => stop());
  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", (event) => {
        if (
          event.fromLocation?.pathname === CAMERA_PATH &&
          event.toLocation.pathname !== CAMERA_PATH
        ) {
          onLeaveCameraScreen();
        }
      }),
    [router],
  );

  function handleStart() {
    if (immersive && !cameraScreen) {
      void navigate({
        to: CAMERA_PATH,
        search: { store: storeSlug },
        state: (previous) => ({ ...previous, scanCameraEntry: true }),
      });
    }
    void start();
  }
  function handleStop() {
    if (!cameraScreen) {
      stop();
      return;
    }
    if (router.latestLocation.state.scanCameraEntry === true) {
      router.history.back();
    } else {
      void navigate({ to: "/scan", search: { store: storeSlug }, replace: true });
    }
  }
  function handleCapture() {
    void capture();
  }
  const shutter = immersive && layout === "portrait";
  const coarsePointer = useCoarsePointer();
  const phoneHandoff = layout === "boxed" && !coarsePointer;
  const trayAnchorRef = useRef<HTMLDivElement>(null);

  const isDirectAdd = !signedIn || storeSlug !== undefined;
  const destinationName =
    storeSlug === undefined
      ? (destination?.name ?? m.scan_a_collection())
      : m.stores_cards_selling();
  const scanPath =
    storeSlug === undefined ? "/scan" : `/scan?store=${encodeURIComponent(storeSlug)}`;

  const settingsProps = {
    languageItems,
    language: cardLanguage ?? ANY_LANGUAGE,
    onLanguageChange: (value: string) => setCardLanguage(value === ANY_LANGUAGE ? null : value),
    muted,
    onMutedChange: setMuted,
    tapToScan,
    onTapToScanChange: setTapToScan,
    zoom,
    onZoomChange: setZoom,
    deviceTooSlow,
  };

  const tray = (
    <ScanSessionTray
      printingsByCard={printingsByCard}
      collections={collections}
      destination={destination}
      adding={adding}
      destinationName={destinationName}
      failedCount={isDirectAdd ? 0 : failedCount}
      onAddDirect={isDirectAdd ? handleAddAllToDestination : undefined}
      forStore={storeSlug !== undefined}
      compact={immersive && layout === "portrait"}
      resumed={resumeNotice !== null}
      notice={
        resumeNotice !== null && (
          <ScanResumeCallout
            cards={resumeNotice.cards}
            when={resumeNotice.when}
            destinationName={destinationName}
            adding={adding}
            onAddAll={handleAddAllToDestination}
            onDiscard={handleClear}
          />
        )
      }
      onAddOne={handleAddOne}
      onRemoveOne={handleRemoveOne}
      onChangePrinting={handleChangePrinting}
      onClear={handleClear}
      onAddAll={handlePickDestination}
      unidentified={unidentified}
      onIdentifyMissed={handleIdentifyMissed}
      onDismissMissed={dismissUnidentified}
    />
  );

  return (
    <CardDetailOverlayProvider onOpenChange={setDetailOpen}>
      {!immersive && <ScanTopBar settings={settingsProps} />}

      <ScanStage
        layout={layout}
        immersive={immersive}
        fullscreen={cameraScreen}
        viewfinder={
          <ScanViewfinder
            videoRef={videoRef}
            overlayRef={overlayRef}
            zoom={zoom}
            active={active}
            immersive={immersive}
            shutter={shutter}
            ghostImageId={ghostImageId}
            ghostConfidence={ghostConfidence(readout.bestScore, readout.lockProgress)}
            ghostLandscape={ghostLandscape}
            ready={ready}
            unavailable={unavailable}
            cameraAvailable={cameraAvailable}
            engineProgress={engineProgress}
            phonePath={phoneHandoff ? scanPath : null}
            onStart={handleStart}
          />
        }
        chrome={
          <ScanChrome
            stoppable={active || cameraScreen}
            settings={settingsProps}
            onStop={handleStop}
          />
        }
        controls={
          <ScanControls
            hint={active ? readout.aimHint : null}
            active={active}
            immersive={immersive}
            shutter={shutter}
            ready={ready}
            cameraAvailable={cameraAvailable}
            captureMode={settings.mode === "capture"}
            onStart={handleStart}
            onStop={handleStop}
            onCapture={handleCapture}
            onIdentifyNow={handleIdentifyNow}
          />
        }
        notices={
          <ScanNotices
            unavailable={unavailable}
            scanError={scanError}
            cameraAvailable={cameraAvailable}
          />
        }
        tray={tray}
        trayAnchorRef={trayAnchorRef}
      />

      <ScanFlightLayer flights={flights} targetRef={trayAnchorRef} onFlightEnd={handleFlightEnd} />

      <ScanPrintingPicker
        request={pickerQueue[0] ?? null}
        onPick={handlePick}
        onDismiss={handlePickerDismiss}
      />
      <ScanPrintingPicker
        request={swapRequest}
        onPick={handleSwapPick}
        onDismiss={handleSwapDismiss}
        title={m.scan_page_swap_title()}
        description={
          swapRow
            ? m.scan_page_swap_description({ name: legendDisplayName(swapRow.printing.card) })
            : ""
        }
      />
      <ScanIdentifySheet
        open={identifyOpen}
        snapshot={identifySnapshot}
        pending={identifyPending}
        failed={identifyFailed}
        candidates={identifyCandidates}
        allPrintings={allPrintings}
        onPick={handleIdentifyPick}
        onPickPrinting={handleIdentifyPickPrinting}
        onDismiss={handleIdentifyDismiss}
      />
      <ScanClearDialog
        count={clearConfirmCount}
        onOpenChange={(open) => {
          if (!open) {
            handleClearCancel();
          }
        }}
        onClear={handleClearNow}
      />
      {storeSlug !== undefined && storeBatch !== null && (
        <StoreScanDialog
          slug={storeSlug}
          batch={storeBatch}
          onSend={sendStoreBatch}
          onFail={failStoreBatch}
          onAdded={finishStoreBatch}
          onClose={closeStoreDialog}
        />
      )}
      {signedIn ? (
        <TakeWishlistFollowUpDialog
          printing={followUp?.printing ?? null}
          entries={followUp?.entries ?? []}
          takenQuantity={followUp?.taken ?? 0}
          onOpenChange={(open) => {
            if (!open) {
              dismissFollowUp();
            }
          }}
        />
      ) : (
        <SignInRequiredDialog
          featureKey={signInOpen ? "scan" : null}
          redirect={scanPath}
          onOpenChange={setSignInOpen}
        />
      )}
    </CardDetailOverlayProvider>
  );
}
