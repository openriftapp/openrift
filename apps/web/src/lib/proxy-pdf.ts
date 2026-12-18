import { legendDisplayName } from "@openrift/shared/card-name";
import { joinCatalog } from "@openrift/shared/catalog-join";
import { errataForLanguage } from "@openrift/shared/errata";
import { imageUrl } from "@openrift/shared/image-url";
import { preferredPrinting } from "@openrift/shared/printing-select";
import { findPrintingArtFallback } from "@openrift/shared/standard";
import type { CatalogResponse } from "@openrift/shared/types/api/catalog";
import type { Card } from "@openrift/shared/types/catalog";
import type { Rarity } from "@openrift/shared/types/enums";
import { WellKnown } from "@openrift/shared/well-known";
import type { jsPDF } from "jspdf";

import { downloadFilename } from "@/lib/download";
import { loadImage } from "@/lib/load-image";
import { createPdfDocument } from "@/lib/pdf-document";
import { loadLogoDataUrl } from "@/lib/pdf-logo";

export type ProxyPageSize = "a4" | "letter";
export type ProxyRenderMode = "image" | "text";

export type ProxyPrintEntry =
  | { cardId: string; preferredPrintingId: string | null; quantity: number }
  | { printingId: string; quantity: number };

export interface ProxyPrintSource {
  id?: string;
  name: string;
  kind: "deck" | "list";
}

interface ProxyOptions {
  pageSize: ProxyPageSize;
  renderMode: ProxyRenderMode;
  cutLines: boolean;
  watermark: boolean;
  source?: ProxyPrintSource;
}

const CARD_WIDTH_MM = 63;
const CARD_HEIGHT_MM = 88;

const COLS = 3;
const ROWS = 3;
const CARDS_PER_PAGE = COLS * ROWS;

const PAGE_SIZES = {
  a4: { width: 210, height: 297 },
  letter: { width: 215.9, height: 279.4 },
} as const;

export interface ProxyCard {
  cardId: string;
  printingId: string | null;
  name: string;
  imageFullUrl: string | null;
  fallbackImageFullUrl: string | null;
  card: Card;
  rarity: Rarity;
  publicCode: string;
  artist: string;
  flavorText: string | null;
  rulesText: string | null;
  effectText: string | null;
}

/** Two deck rows pinned to different printings of the same card must render distinct images. */
export function proxyRenderKey(proxyCard: ProxyCard): string {
  return proxyCard.printingId === null
    ? proxyCard.cardId
    : `${proxyCard.printingId}:${proxyCard.cardId}`;
}

/** A printing entry prints that edition; a card entry prints its pinned printing, else the viewer's language. */
export function resolveProxyCards(
  entries: readonly ProxyPrintEntry[],
  catalog: CatalogResponse,
  languageOrder: readonly string[],
): ProxyCard[] {
  const { cardsById, printings } = joinCatalog(catalog);
  const printingsByCardId = Map.groupBy(printings, (printing) => printing.cardId);

  const frontByPrintingId = new Map(
    printings
      .filter((printing) => printing.side === 1)
      .map((printing) => [printing.printingId, printing]),
  );

  const result: ProxyCard[] = [];
  for (const entry of entries) {
    const exactPrinting =
      "printingId" in entry ? frontByPrintingId.get(entry.printingId) : undefined;
    const cardId = "cardId" in entry ? entry.cardId : exactPrinting?.cardId;
    if (cardId === undefined) {
      continue;
    }
    const card = cardsById[cardId];
    if (!card) {
      continue;
    }
    const candidates = printingsByCardId.get(cardId) ?? [];
    const pinnedId = "preferredPrintingId" in entry ? entry.preferredPrintingId : undefined;
    const printing =
      exactPrinting ??
      candidates.find((side) => side.printingId === pinnedId) ??
      preferredPrinting(candidates, languageOrder);

    const firstImageId = printing?.images[0]?.imageId ?? null;
    const imageFullUrl = firstImageId ? imageUrl(firstImageId, "full") : null;
    const fallback = printing ? findPrintingArtFallback(printing, candidates) : null;
    const fallbackImageFullUrl = fallback ? imageUrl(fallback.image.imageId, "full") : null;
    const flavorText = printing?.flavorText ?? null;
    const errata = errataForLanguage(card.errata, printing?.language ?? WellKnown.language.EN);
    const rulesText = printing?.printedRulesText ?? errata?.correctedRulesText ?? null;
    const effectText = printing?.printedEffectText ?? errata?.correctedEffectText ?? null;

    for (let copy = 0; copy < entry.quantity; copy++) {
      result.push({
        cardId,
        printingId: printing?.printingId ?? null,
        name: legendDisplayName(card),
        imageFullUrl,
        fallbackImageFullUrl,
        card,
        rarity: printing?.rarity ?? WellKnown.rarity.COMMON,
        publicCode: printing?.publicCode ?? "",
        artist: printing?.artist ?? "",
        flavorText,
        rulesText,
        effectText,
      });
    }
  }
  return result;
}

const RENDER_WIDTH_PX = 504;
const RENDER_HEIGHT_PX = 704;
const CARD_IMAGE_TIMEOUT_MS = 15_000;

export interface RenderedCard {
  dataUrl: string;
  rotated: boolean;
}

async function loadImageAsDataUrl(url: string): Promise<RenderedCard> {
  const img = await loadImage(url, { crossOrigin: "anonymous", timeoutMs: CARD_IMAGE_TIMEOUT_MS });

  const isLandscape = img.naturalWidth > img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = RENDER_WIDTH_PX;
  canvas.height = RENDER_HEIGHT_PX;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to get canvas 2d context");
  }

  if (isLandscape) {
    ctx.translate(0, RENDER_HEIGHT_PX);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(img, 0, 0, RENDER_HEIGHT_PX, RENDER_WIDTH_PX);
  } else {
    ctx.drawImage(img, 0, 0, RENDER_WIDTH_PX, RENDER_HEIGHT_PX);
  }

  return { dataUrl: canvas.toDataURL("image/png"), rotated: isLandscape };
}

export async function prerenderImageCards(
  proxyCards: ProxyCard[],
  onProgress?: (current: number, total: number) => void,
): Promise<Map<string, RenderedCard>> {
  const uniqueCards = new Map<string, ProxyCard>();
  for (const proxyCard of proxyCards) {
    const key = proxyRenderKey(proxyCard);
    if (!uniqueCards.has(key) && (proxyCard.imageFullUrl || proxyCard.fallbackImageFullUrl)) {
      uniqueCards.set(key, proxyCard);
    }
  }

  const rendered = new Map<string, RenderedCard>();
  let completed = 0;
  const total = uniqueCards.size;

  for (const [key, proxyCard] of uniqueCards) {
    onProgress?.(++completed, total);
    const urls = [proxyCard.imageFullUrl, proxyCard.fallbackImageFullUrl].filter(
      (url) => url !== null,
    );
    for (const url of urls) {
      try {
        rendered.set(key, await loadImageAsDataUrl(url));
        break;
      } catch (error) {
        console.error(`Failed to load image "${url}" for "${proxyCard.name}":`, error);
      }
    }
  }

  return rendered;
}

async function drawWatermark(doc: jsPDF, slotX: number, slotY: number): Promise<void> {
  const label = "PROXY";
  const fontSize = 7;
  const paddingX = 2.5;
  const paddingY = 1.2;
  const topOffset = 2.5;
  const logoSize = fontSize * 0.35 + paddingY;
  const logoGap = 1;

  doc.setFontSize(fontSize);
  const textWidth = doc.getTextWidth(label);
  const pillWidth = paddingX + logoSize + logoGap + textWidth + paddingX;
  const pillHeight = fontSize * 0.35 + paddingY * 2;
  const pillX = slotX + (CARD_WIDTH_MM - pillWidth) / 2;
  const pillY = slotY + topOffset;

  doc.setFillColor(0, 0, 0);
  doc.roundedRect(pillX, pillY, pillWidth, pillHeight, 1.5, 1.5, "F");

  try {
    const logoDataUrl = await loadLogoDataUrl();
    const logoY = pillY + (pillHeight - logoSize) / 2;
    doc.addImage(logoDataUrl, "PNG", pillX + paddingX, logoY, logoSize, logoSize);
  } catch {
    // Skip logo if it fails to load
  }

  const textX = pillX + paddingX + logoSize + logoGap + textWidth / 2;
  doc.setTextColor(255, 255, 255);
  doc.text(label, textX, pillY + pillHeight / 2, {
    align: "center",
    baseline: "middle",
  });
}

function drawCutLines(
  doc: jsPDF,
  marginX: number,
  marginY: number,
  pageWidth: number,
  pageHeight: number,
): void {
  doc.setDrawColor(200, 200, 200);
  doc.setLineWidth(0.2);

  for (let col = 0; col <= COLS; col++) {
    const lineX = marginX + col * CARD_WIDTH_MM;
    doc.line(lineX, 0, lineX, pageHeight);
  }

  for (let row = 0; row <= ROWS; row++) {
    const lineY = marginY + row * CARD_HEIGHT_MM;
    doc.line(0, lineY, pageWidth, lineY);
  }
}

function drawFallbackCard(doc: jsPDF, name: string, slotX: number, slotY: number): void {
  doc.setDrawColor(200, 200, 200);
  doc.rect(slotX, slotY, CARD_WIDTH_MM, CARD_HEIGHT_MM);
  doc.setFontSize(8);
  doc.setTextColor(100, 100, 100);
  doc.text(name, slotX + CARD_WIDTH_MM / 2, slotY + CARD_HEIGHT_MM / 2, {
    align: "center",
    baseline: "middle",
  });
}

/** Triggers a browser download; does not return the PDF. */
export async function assembleProxyPdf(
  proxyCards: ProxyCard[],
  renderedCards: Map<string, RenderedCard>,
  options: ProxyOptions,
): Promise<void> {
  if (proxyCards.length === 0) {
    return;
  }

  const page = PAGE_SIZES[options.pageSize];
  const marginX = (page.width - COLS * CARD_WIDTH_MM) / 2;
  const marginY = (page.height - ROWS * CARD_HEIGHT_MM) / 2;

  const doc = createPdfDocument({
    orientation: "portrait",
    unit: "mm",
    format: options.pageSize === "a4" ? "a4" : "letter",
  });

  const totalPages = Math.ceil(proxyCards.length / CARDS_PER_PAGE);

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    if (pageIdx > 0) {
      doc.addPage();
    }

    if (options.cutLines) {
      drawCutLines(doc, marginX, marginY, page.width, page.height);
    }

    const pageStart = pageIdx * CARDS_PER_PAGE;
    const pageEnd = Math.min(pageStart + CARDS_PER_PAGE, proxyCards.length);

    for (const [slotIdx, proxyCard] of proxyCards.slice(pageStart, pageEnd).entries()) {
      const col = slotIdx % COLS;
      const row = Math.floor(slotIdx / COLS);
      const slotX = marginX + col * CARD_WIDTH_MM;
      const slotY = marginY + row * CARD_HEIGHT_MM;

      const rendered = renderedCards.get(proxyRenderKey(proxyCard));

      if (rendered) {
        doc.addImage({
          imageData: rendered.dataUrl,
          format: "PNG",
          x: slotX,
          y: slotY,
          width: CARD_WIDTH_MM,
          height: CARD_HEIGHT_MM,
          compression: "FAST",
        });
      } else {
        drawFallbackCard(doc, proxyCard.name, slotX, slotY);
      }

      if (options.watermark) {
        await drawWatermark(doc, slotX, slotY);
      }
    }
  }

  doc.save(
    `${downloadFilename({ base: options.source?.name ?? "", fallback: options.source?.kind ?? "deck", id: options.source?.id })}-proxies.pdf`,
  );
}
