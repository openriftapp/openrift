import { legendDisplayName } from "@openrift/shared/card-name";
import type { CatalogResponse } from "@openrift/shared/types/api/catalog";
import type { DeckZone } from "@openrift/shared/types/enums";
import { WellKnown } from "@openrift/shared/well-known";
import { useQueryClient } from "@tanstack/react-query";
import { PrinterIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Suspense, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { SettingsRow } from "@/components/layout/settings-row";
import { Button } from "@/components/ui/button";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldLabel } from "@/components/ui/field";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Switch } from "@/components/ui/switch";
import { CardPlaceholderImage } from "@/features/cards/components/card-placeholder-image";
import { catalogKeys } from "@/features/cards/lib/cards-query-keys";
import type { CatalogEntry } from "@/features/cards/lib/catalog-queries";
import { catalogQueryOptions, ensureCatalogComplete } from "@/features/cards/lib/catalog-queries";
import type { RenderHandoff } from "@/lib/html-capture";
import { captureElementCanvas, createRenderHandoff } from "@/lib/html-capture";
import { initQueryOptions } from "@/lib/init-queries";
import { effectiveLanguageOrder } from "@/lib/language-order";
import type {
  ProxyCard,
  ProxyPageSize,
  ProxyPrintEntry,
  ProxyPrintSource,
  ProxyRenderMode,
  RenderedCard,
} from "@/lib/proxy-pdf";
import { useConstant } from "@/lib/use-constant";
import { m } from "@/paraglide/messages.js";
import { useDisplayStore } from "@/stores/display-store";

type OrderProxyCards = (zoneOrder: DeckZone[]) => readonly ProxyPrintEntry[];

const RENDER_WIDTH_PX = 504;

function renderModeLabels(): Record<ProxyRenderMode, string> {
  return {
    image: m.decks_dialog_print_render_image(),
    text: m.decks_dialog_print_render_text(),
  };
}

function pageSizeLabels(): Record<ProxyPageSize, string> {
  return {
    a4: "A4",
    letter: m.decks_dialog_print_page_letter(),
  };
}

/** The element must already be in the page's React tree (with all providers). */
async function captureElement(element: HTMLElement): Promise<string> {
  const canvas = await captureElementCanvas(element);
  return canvas.toDataURL("image/png");
}

interface RenderingCard {
  card: ProxyCard;
  key: string;
}

interface GenerateProxyPdfParams {
  cards: readonly ProxyPrintEntry[];
  catalog: CatalogResponse;
  languages: string[];
  renderMode: ProxyRenderMode;
  pageSize: ProxyPageSize;
  cutLines: boolean;
  watermark: boolean;
  source: ProxyPrintSource;
  orderCards?: OrderProxyCards;
  queryClient: ReturnType<typeof useQueryClient>;
  renderHandoff: RenderHandoff;
  setProgress: (progress: { current: number; total: number }) => void;
  setRendering: (rendering: RenderingCard | null) => void;
  setPreviewUrl: (url: string | null) => void;
}

/**
 * Lives at module scope: react-compiler bails on "value blocks within try/catch"
 * when this mixed async/branch/try-catch control flow sits inside the component.
 */
async function generateProxyPdf({
  cards,
  catalog,
  languages,
  renderMode,
  pageSize,
  cutLines,
  watermark,
  source,
  orderCards,
  queryClient,
  renderHandoff,
  setProgress,
  setRendering,
  setPreviewUrl,
}: GenerateProxyPdfParams): Promise<void> {
  const { assembleProxyPdf, prerenderImageCards, proxyRenderKey, resolveProxyCards } =
    await import("@/lib/proxy-pdf");
  // Pre-fetch so CardText doesn't suspend during rendering.
  const init = await queryClient.query({ ...initQueryOptions, staleTime: "static" });
  const languageRows = init.enums.languages;
  const languageOrder = effectiveLanguageOrder(languages, languageRows);
  const zoneRows = init.enums.deckZones;
  const zoneOrder = zoneRows
    .toSorted((a, b) => a.sortOrder - b.sortOrder)
    .map((zone) => zone.slug as DeckZone);

  const orderedCards = orderCards?.(zoneOrder) ?? cards;
  const proxyCards = resolveProxyCards(orderedCards, catalog, languageOrder);
  const renderedCards = new Map<string, RenderedCard>();

  if (renderMode === "image") {
    const imageCards = await prerenderImageCards(proxyCards, (current, total) => {
      setProgress({ current, total });
    });
    imageCards.forEach((rendered, key) => {
      renderedCards.set(key, rendered);
    });
  } else {
    const seenKeys = new Set<string>();
    const uniqueCards: ProxyCard[] = [];
    for (const proxyCard of proxyCards) {
      const key = proxyRenderKey(proxyCard);
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        uniqueCards.push(proxyCard);
      }
    }

    for (const [cardIdx, proxyCard] of uniqueCards.entries()) {
      setProgress({ current: cardIdx + 1, total: uniqueCards.length });

      const key = proxyRenderKey(proxyCard);
      setRendering({ card: proxyCard, key });
      const element = await renderHandoff.waitFor(key);
      try {
        const dataUrl = await captureElement(element);
        renderedCards.set(key, { dataUrl, rotated: false });
        setPreviewUrl(dataUrl);
      } catch (error) {
        console.error(`Failed to capture card "${proxyCard.name}":`, error);
      }
    }

    setRendering(null);
  }

  if (renderMode === "image") {
    const missingCards = proxyCards.filter(
      (proxyCard) => !renderedCards.has(proxyRenderKey(proxyCard)),
    );
    const uniqueMissing = new Map<string, ProxyCard>();
    for (const proxyCard of missingCards) {
      const key = proxyRenderKey(proxyCard);
      if (!uniqueMissing.has(key)) {
        uniqueMissing.set(key, proxyCard);
      }
    }

    for (const proxyCard of uniqueMissing.values()) {
      const key = proxyRenderKey(proxyCard);
      setRendering({ card: proxyCard, key });
      const element = await renderHandoff.waitFor(key);
      try {
        const dataUrl = await captureElement(element);
        renderedCards.set(key, { dataUrl, rotated: false });
        setPreviewUrl(dataUrl);
      } catch (error) {
        console.error(`Failed to capture fallback card "${proxyCard.name}":`, error);
      }
    }
    setRendering(null);
  }

  await assembleProxyPdf(proxyCards, renderedCards, {
    pageSize,
    renderMode,
    cutLines,
    watermark,
    source,
  });
}

async function loadProxyCatalog(
  queryClient: ReturnType<typeof useQueryClient>,
  cards: readonly ProxyPrintEntry[],
  renderMode: ProxyRenderMode,
): Promise<CatalogResponse> {
  let entry =
    queryClient.getQueryData<CatalogEntry>(catalogKeys.all) ??
    (await queryClient.query({ ...catalogQueryOptions, select: undefined }));
  if (!entry) {
    throw new Error("The catalog is unavailable for proxy printing.");
  }
  const hasMissingPrinting = (catalog: CatalogResponse) =>
    cards.some((card) => "printingId" in card && !catalog.printings[card.printingId]);
  if (
    entry.partialLanguages !== null &&
    (hasMissingPrinting(entry.catalog) ||
      (renderMode === "image" && !entry.partialLanguages.includes(WellKnown.language.EN)))
  ) {
    await ensureCatalogComplete(queryClient);
    entry = queryClient.getQueryData<CatalogEntry>(catalogKeys.all) ?? entry;
  }
  if (hasMissingPrinting(entry.catalog)) {
    throw new Error("An edition requested for proxy printing is missing from the catalog.");
  }
  return entry.catalog;
}

export function ProxyPrintPanel({
  cards,
  source,
  orderCards,
  leadingFields,
  onDone,
}: {
  cards: readonly ProxyPrintEntry[];
  source: ProxyPrintSource;
  orderCards?: OrderProxyCards;
  leadingFields?: (state: { generating: boolean }) => ReactNode;
  onDone: () => void;
}) {
  const [renderMode, setRenderMode] = useState<ProxyRenderMode>("image");
  const [pageSize, setPageSize] = useState<ProxyPageSize>("a4");
  const [cutLines, setCutLines] = useState(false);
  const [watermark, setWatermark] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [rendering, setRendering] = useState<RenderingCard | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const renderHandoff = useConstant(createRenderHandoff);
  const queryClient = useQueryClient();
  const languages = useDisplayStore((state) => state.languages);

  const handleGenerate = async () => {
    if (cards.length === 0) {
      return;
    }

    setGenerating(true);
    setProgress({ current: 0, total: 0 });
    setPreviewUrl(null);

    try {
      const catalog = await loadProxyCatalog(queryClient, cards, renderMode);
      await generateProxyPdf({
        cards,
        catalog,
        languages,
        renderMode,
        pageSize,
        cutLines,
        watermark,
        source,
        orderCards,
        queryClient,
        renderHandoff,
        setProgress,
        setRendering,
        setPreviewUrl,
      });
      onDone();
    } catch (error) {
      setGenerating(false);
      setRendering(null);
      toast.error(m.decks_dialog_print_pdf_failed());
      throw error;
    }
    setGenerating(false);
    setRendering(null);
  };

  return (
    <DialogForm onSubmit={() => void handleGenerate()}>
      <div className="flex flex-col gap-4">
        {leadingFields?.({ generating })}
        <Field>
          <FieldLabel htmlFor="proxy-render-mode">{m.decks_dialog_print_render_mode()}</FieldLabel>
          <SimpleSelect
            id="proxy-render-mode"
            items={Object.entries(renderModeLabels()).map(([value, label]) => ({
              value: value as ProxyRenderMode,
              label,
            }))}
            value={renderMode}
            onChange={setRenderMode}
            className="w-full"
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="proxy-page-size">{m.decks_dialog_print_page_size()}</FieldLabel>
          <SimpleSelect
            id="proxy-page-size"
            items={Object.entries(pageSizeLabels()).map(([value, label]) => ({
              value: value as ProxyPageSize,
              label,
            }))}
            value={pageSize}
            onChange={setPageSize}
            className="w-full"
          />
        </Field>

        <SettingsRow label={m.decks_dialog_print_cut_lines()} htmlFor="proxy-cut-lines">
          <Switch id="proxy-cut-lines" checked={cutLines} onCheckedChange={setCutLines} />
        </SettingsRow>

        <SettingsRow label={m.decks_dialog_print_watermark()} htmlFor="proxy-watermark">
          <Switch id="proxy-watermark" checked={watermark} onCheckedChange={setWatermark} />
        </SettingsRow>

        {previewUrl && (
          <div className="flex justify-center">
            <ImgWithFallback
              src={previewUrl}
              alt={m.decks_dialog_print_preview_alt()}
              className="aspect-card w-48 rounded-md"
              fallback={null}
            />
          </div>
        )}

        <Button
          type="submit"
          className="self-start"
          pending={generating}
          disabled={cards.length === 0}
        >
          <PrinterIcon className="size-4" />
          {generating
            ? progress.total > 0
              ? m.decks_dialog_print_rendering({
                  current: progress.current,
                  total: progress.total,
                })
              : m.decks_dialog_print_generating()
            : m.decks_dialog_print_generate_pdf()}
        </Button>
      </div>

      {/* Portalled out of the dialog so the popup's transform/scroll box can't clip it. */}
      {rendering &&
        createPortal(
          <Suspense fallback={null}>
            <div
              key={rendering.key}
              ref={(element) => renderHandoff.report(rendering.key, element)}
              style={{
                position: "fixed",
                left: -9999,
                top: 0,
                width: RENDER_WIDTH_PX,
                pointerEvents: "none",
              }}
            >
              <CardPlaceholderImage
                name={legendDisplayName(rendering.card.card)}
                domain={rendering.card.card.domains}
                energy={rendering.card.card.energy}
                might={rendering.card.card.might}
                power={rendering.card.card.power}
                types={rendering.card.card.types}
                superTypes={rendering.card.card.superTypes}
                tags={rendering.card.card.tags}
                rulesText={rendering.card.rulesText}
                effectText={rendering.card.effectText}
                mightBonus={rendering.card.card.mightBonus}
                flavorText={rendering.card.flavorText}
                rarity={rendering.card.rarity}
                publicCode={rendering.card.publicCode}
                artist={rendering.card.artist}
              />
            </div>
          </Suspense>,
          document.body,
        )}
    </DialogForm>
  );
}
