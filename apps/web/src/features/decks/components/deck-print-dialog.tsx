import { FileTextIcon, PrinterIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { ProxyPrintPanel } from "@/features/decks/components/proxy-print-panel";
import { useDeckCards } from "@/features/decks/hooks/use-deck-builder";
import { useLocalDeckImageBody } from "@/features/decks/hooks/use-local-deck-image-body";
import { useIsLocalDeck } from "@/features/decks/hooks/use-local-decks";
import { useProxyCopiesByCard } from "@/features/decks/hooks/use-proxy-copies-by-card";
import { useViewerDeckOwnership } from "@/features/decks/hooks/use-viewer-deck-ownership";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import { sortCardsLikeSidebar } from "@/features/decks/lib/deck-card-sort";
import type { DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import type { LocalDeckImageBody } from "@/features/decks/lib/local-deck-image-body";
import { isLocalDeck } from "@/features/decks/lib/local-decks-collection";
import type { ProxyPrintScope } from "@/features/decks/lib/proxy-print-scope";
import { proxyCopyCount, proxyPrintCards } from "@/features/decks/lib/proxy-print-scope";
import type { PublicDeckSource } from "@/features/decks/lib/public-deck-source";
import type {
  RegistrationFields,
  RegistrationPageSize,
} from "@/features/decks/lib/registration-pdf";
import { useSession } from "@/hooks/use-session";
import { downloadFilename } from "@/lib/download";
import type { DeckImageOptions } from "@/lib/share-image";
import {
  deckImageFromCardsUrl,
  deckOwnerImageUrl,
  deckShareImageUrl,
  fetchImageBlob,
  fetchImageBlobFromPost,
} from "@/lib/share-image";
import { getSiteUrl } from "@/lib/site-config";
import { m } from "@/paraglide/messages.js";
import { useDisplayStore } from "@/stores/display-store";

function tabDescriptions(): Record<"proxies" | "registration", string> {
  return {
    proxies: m.decks_dialog_print_desc_proxies(),
    registration: m.decks_dialog_print_desc_registration(),
  };
}

function pageSizeLabels(): Record<RegistrationPageSize, string> {
  return {
    a4: "A4",
    letter: m.decks_dialog_print_page_letter(),
  };
}

/**
 * Dynamic import at module scope: react-compiler can't lower an `import()` inside a component
 * and bails on the whole file, and eager import would put jsPDF on every deck tile's page.
 */
async function loadRegistrationPdfGenerator() {
  const module = await import("@/features/decks/lib/registration-pdf");
  return module.generateRegistrationPdf;
}

/** Module scope for the same reasons as loadRegistrationPdfGenerator above. */
async function loadImagePdfDownloader() {
  const module = await import("@/lib/image-pdf");
  return module.downloadImageAsPdf;
}

function DeckProxyPrintPanel({
  cards,
  deckId,
  deckName,
  ownershipData,
  computeViewerOwnership,
  homeCollectionId,
  initialScope,
  onDone,
}: {
  cards: DeckBuilderCard[];
  deckId: string;
  deckName: string;
  ownershipData?: DeckOwnershipData;
  computeViewerOwnership: boolean;
  homeCollectionId?: string | null;
  initialScope: ProxyPrintScope;
  onDone: () => void;
}) {
  const [scope, setScope] = useState<ProxyPrintScope>(initialScope);
  const marketplace = useDisplayStore((state) => state.marketplaceOrder[0]);
  const { data: session } = useSession();
  const isLoggedIn = Boolean(session?.user);
  const viewerOwnership = useViewerDeckOwnership(cards, {
    enabled: computeViewerOwnership && isLoggedIn,
    isLoggedIn,
    marketplace,
  });
  const offerMissing = isLoggedIn && (ownershipData !== undefined || computeViewerOwnership);
  const ownership = offerMissing ? (ownershipData ?? viewerOwnership) : undefined;
  const proxiesByCard = useProxyCopiesByCard(offerMissing, homeCollectionId);
  const missingCards =
    ownership && proxiesByCard
      ? proxyPrintCards(cards, "missing", ownership, proxiesByCard)
      : undefined;
  const printCards = offerMissing && scope === "missing" ? (missingCards ?? []) : cards;
  const missingCount = missingCards && proxyCopyCount(missingCards);

  return (
    <ProxyPrintPanel
      cards={printCards}
      source={{ name: deckName, id: deckId, kind: "deck" }}
      orderCards={(zoneOrder) => sortCardsLikeSidebar(printCards, zoneOrder)}
      leadingFields={
        offerMissing
          ? ({ generating }) => (
              <Field>
                <FieldLabel htmlFor="proxy-scope">{m.decks_dialog_print_proxy_scope()}</FieldLabel>
                <SimpleSelect<ProxyPrintScope>
                  id="proxy-scope"
                  items={[
                    {
                      value: "all",
                      label: m.decks_dialog_print_proxy_scope_all({ count: proxyCopyCount(cards) }),
                    },
                    {
                      value: "missing",
                      label: m.decks_dialog_print_proxy_scope_missing({
                        count: missingCount ?? "…",
                      }),
                      disabled: !missingCount,
                    },
                  ]}
                  value={scope}
                  onChange={setScope}
                  disabled={generating}
                  className="w-full"
                />
              </Field>
            )
          : undefined
      }
      onDone={onDone}
    />
  );
}

function RegistrationPrintPanel({
  cards,
  deckId,
  deckName,
}: {
  cards: DeckBuilderCard[];
  deckId: string;
  deckName: string;
}) {
  const { data: session } = useSession();
  const nameParts = (session?.user?.name ?? "").trim().split(/\s+/u);

  const [regDeckName, setRegDeckName] = useState(deckName);
  const [firstName, setFirstName] = useState(nameParts[0] ?? "");
  const [lastName, setLastName] = useState(nameParts.slice(1).join(" "));
  const [riotId, setRiotId] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventName, setEventName] = useState("");
  const [eventLocation, setEventLocation] = useState("");
  const [deckDesigner, setDeckDesigner] = useState("");
  const [pageSize, setPageSize] = useState<RegistrationPageSize>("a4");
  const [generating, setGenerating] = useState(false);

  const handleGenerate = async () => {
    if (cards.length === 0) {
      return;
    }
    setGenerating(true);
    const fields: RegistrationFields = {
      deckName: regDeckName,
      deckDesigner,
      firstName,
      lastName,
      riotId,
      eventDate,
      eventName,
      eventLocation,
    };
    const generateRegistrationPdf = await loadRegistrationPdfGenerator();
    try {
      await generateRegistrationPdf(fields, cards, pageSize, getSiteUrl(), deckId);
    } catch (error) {
      setGenerating(false);
      throw error;
    }
    setGenerating(false);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field className="col-span-2">
          <FieldLabel htmlFor="reg-deck-name">{m.decks_dialog_print_reg_deck_name()}</FieldLabel>
          <Input
            id="reg-deck-name"
            value={regDeckName}
            onChange={(event) => setRegDeckName(event.target.value)}
            placeholder={m.decks_dialog_print_reg_deck_name_placeholder()}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="reg-first-name">{m.decks_dialog_print_reg_first_name()}</FieldLabel>
          <Input
            id="reg-first-name"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="reg-last-name">{m.decks_dialog_print_reg_last_name()}</FieldLabel>
          <Input
            id="reg-last-name"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
          />
        </Field>
        <Field className="col-span-2">
          <FieldLabel htmlFor="reg-riot-id">Riot ID</FieldLabel>
          <Input
            id="reg-riot-id"
            value={riotId}
            onChange={(event) => setRiotId(event.target.value)}
            placeholder="Name#TAG"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="reg-event-date">{m.decks_dialog_print_reg_event_date()}</FieldLabel>
          <DatePicker id="reg-event-date" value={eventDate || null} onValueChange={setEventDate} />
        </Field>
        <Field>
          <FieldLabel htmlFor="reg-event-name">{m.decks_dialog_print_reg_event_name()}</FieldLabel>
          <Input
            id="reg-event-name"
            value={eventName}
            onChange={(event) => setEventName(event.target.value)}
          />
        </Field>
        <Field className="col-span-2">
          <FieldLabel htmlFor="reg-event-location">
            {m.decks_dialog_print_reg_event_location()}
          </FieldLabel>
          <Input
            id="reg-event-location"
            value={eventLocation}
            onChange={(event) => setEventLocation(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="reg-deck-designer">
            {m.decks_dialog_print_reg_deck_designer()}
          </FieldLabel>
          <Input
            id="reg-deck-designer"
            value={deckDesigner}
            onChange={(event) => setDeckDesigner(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="registration-page-size">
            {m.decks_dialog_print_page_size()}
          </FieldLabel>
          <SimpleSelect
            id="registration-page-size"
            items={Object.entries(pageSizeLabels()).map(([value, label]) => ({
              value: value as RegistrationPageSize,
              label,
            }))}
            value={pageSize}
            onChange={setPageSize}
            className="w-full"
          />
        </Field>
      </div>

      <Button
        className="self-start"
        onClick={() => void handleGenerate()}
        pending={generating}
        disabled={cards.length === 0}
      >
        <FileTextIcon className="size-4" />
        {m.decks_dialog_print_download_pdf()}
      </Button>
    </div>
  );
}

function fetchSheetImage(
  deckId: string,
  publicSource: PublicDeckSource | undefined,
  options: DeckImageOptions,
  imageBody: () => LocalDeckImageBody,
): Promise<Blob> {
  if (publicSource) {
    return fetchImageBlob(
      deckShareImageUrl(getSiteUrl(), publicSource.shareToken, publicSource.imageVersion, options),
    );
  }
  if (isLocalDeck(deckId)) {
    return fetchImageBlobFromPost(deckImageFromCardsUrl(getSiteUrl(), options), imageBody());
  }
  return fetchImageBlob(deckOwnerImageUrl(getSiteUrl(), deckId, options));
}

export function DeckSheetPrintPanel({
  deckId,
  deckName,
  cards,
  publicSource,
  isShared = false,
}: {
  deckId: string;
  deckName: string;
  cards?: DeckBuilderCard[];
  publicSource?: PublicDeckSource;
  isShared?: boolean;
}) {
  const isLocal = useIsLocalDeck(deckId);
  const qrAvailable = !isLocal && (publicSource !== undefined || isShared);
  const imageBody = useLocalDeckImageBody(deckId, deckName, cards);
  const [qr, setQr] = useState(true);
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    const options = { size: "hq" as const, qr: qrAvailable && qr };
    const blob = fetchSheetImage(deckId, publicSource, options, imageBody);
    const filename = `${downloadFilename({ base: deckName, fallback: "deck", id: deckId })}-sheet.pdf`;
    // React Compiler can't yet lower try/finally, so reset in both paths.
    try {
      const downloadImageAsPdf = await loadImagePdfDownloader();
      await downloadImageAsPdf(await blob, filename);
      setDownloading(false);
    } catch {
      toast.error(m.decks_dialog_print_pdf_failed());
      setDownloading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm">{m.decks_dialog_print_sheet_description()}</p>
      {qrAvailable && (
        <Field orientation="horizontal">
          <Checkbox
            id="deck-sheet-include-qr"
            checked={qr}
            onCheckedChange={(checked) => setQr(checked === true)}
          />
          <FieldLabel htmlFor="deck-sheet-include-qr">
            {m.decks_dialog_print_sheet_qr_label()}
          </FieldLabel>
        </Field>
      )}
      <Button className="self-start" onClick={() => void handleDownload()} pending={downloading}>
        <PrinterIcon className="size-4" />
        {m.decks_dialog_print_download_pdf()}
      </Button>
    </div>
  );
}

export type DeckPrintKind = "proxies" | "registration";

interface DeckPrintDialogProps {
  kind: DeckPrintKind;
  deckId: string;
  deckName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cards?: DeckBuilderCard[];
  ownershipData?: DeckOwnershipData;
  computeViewerOwnership?: boolean;
  homeCollectionId?: string | null;
  initialScope?: ProxyPrintScope;
}

function printTitles(): Record<DeckPrintKind, string> {
  return {
    proxies: m.decks_dialog_print_title_proxies(),
    registration: m.decks_dialog_print_title_registration(),
  };
}

export function DeckPrintDialog({
  kind,
  deckId,
  deckName,
  open,
  onOpenChange,
  cards: cardsProp,
  ownershipData,
  computeViewerOwnership = false,
  homeCollectionId,
  initialScope = "all",
}: DeckPrintDialogProps) {
  // Subscribing only when cardsProp is omitted keeps the deck-list menus from
  // opening one draft per row; the editor still gets the live draft.
  const liveCards = useDeckCards(cardsProp === undefined ? deckId : "");
  const cards = cardsProp ?? liveCards;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{printTitles()[kind]}</DialogTitle>
          <DialogDescription>{tabDescriptions()[kind]}</DialogDescription>
        </DialogHeader>
        {kind === "proxies" ? (
          <DeckProxyPrintPanel
            cards={cards}
            deckId={deckId}
            deckName={deckName}
            ownershipData={ownershipData}
            computeViewerOwnership={computeViewerOwnership}
            homeCollectionId={homeCollectionId}
            initialScope={initialScope}
            onDone={() => onOpenChange(false)}
          />
        ) : (
          <RegistrationPrintPanel cards={cards} deckId={deckId} deckName={deckName} />
        )}
      </DialogContent>
    </Dialog>
  );
}
