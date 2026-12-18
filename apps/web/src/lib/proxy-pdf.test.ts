import { makeCatalogReference } from "@openrift/shared/test-factories";
import type {
  CatalogResponse,
  CatalogResponsePrintingValue,
  CatalogSetResponse,
} from "@openrift/shared/types/api/catalog";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sortCardsLikeSidebar } from "@/features/decks/lib/deck-card-sort";
import {
  assembleProxyPdf,
  prerenderImageCards,
  proxyRenderKey,
  resolveProxyCards,
} from "@/lib/proxy-pdf";
import { resetIdCounter, stubCard, stubDeckBuilderCard, stubPrinting } from "@/test/factories";

const saved = vi.hoisted(() => [] as string[]);

vi.mock("@/lib/pdf-document", () => ({
  createPdfDocument: () => ({
    addPage: () => {},
    addImage: () => {},
    setDrawColor: () => {},
    setFontSize: () => {},
    setTextColor: () => {},
    rect: () => {},
    text: () => {},
    save: (filename: string) => saved.push(filename),
  }),
}));

vi.mock("@/lib/load-image", () => ({
  loadImage: (src: string) =>
    src.includes("broken")
      ? Promise.reject(new Error("Image failed to load"))
      : Promise.resolve({ naturalWidth: 2, naturalHeight: 3 }),
}));

function stubSet(overrides: Partial<CatalogSetResponse> = {}): CatalogSetResponse {
  return {
    id: overrides.id ?? "set-en-first",
    slug: overrides.slug ?? "rb1",
    name: overrides.name ?? "Origins",
    releases: overrides.releases ?? { EN: { releasedAt: "2024-01-01", precision: "day" } },
    setType: overrides.setType ?? "main",
  };
}

function toCatalogPrinting(
  printing: ReturnType<typeof stubPrinting>,
): CatalogResponsePrintingValue {
  const {
    printingId: _id,
    card: _card,
    setSlug: _setSlug,
    setReleased: _setReleased,
    markers,
    distributionChannels,
    ...rest
  } = printing;
  return {
    ...rest,
    markers: markers.map((marker) => marker.slug),
    distributionChannels: distributionChannels.map((link) => ({ channel: link.channel.slug })),
  };
}

function buildCatalog(
  sets: CatalogSetResponse[],
  printings: ReturnType<typeof stubPrinting>[],
): CatalogResponse {
  return {
    sets,
    cards: Object.fromEntries(
      printings.map((p) => {
        const { slug: _slug, ...cardWithoutSlug } = p.card;
        return [p.cardId, { slug: p.card.slug, ...cardWithoutSlug }];
      }),
    ),
    printings: Object.fromEntries(printings.map((p) => [p.printingId, toCatalogPrinting(p)])),
    ...makeCatalogReference({ markers: printings.flatMap((p) => p.markers) }),
  };
}

describe("resolveProxyCards", () => {
  beforeEach(() => {
    resetIdCounter();
  });

  it("uses the printing pinned via preferredPrintingId", () => {
    const card = stubCard({ slug: "RB1-001", name: "Test Card" });
    const enPrinting = stubPrinting({
      cardId: "card-1",
      setId: "set-1",
      shortCode: "RB1-001",
      language: "EN",
      images: [{ imageId: "en-image-id-aa" }],
      card,
    });
    const scPrinting = stubPrinting({
      cardId: "card-1",
      setId: "set-1",
      shortCode: "RB1-001",
      language: "SC",
      images: [{ imageId: "sc-image-id-bb" }],
      card,
    });
    const catalog = buildCatalog([stubSet({ id: "set-1" })], [enPrinting, scPrinting]);
    const deckCards = [
      stubDeckBuilderCard({ cardId: "card-1", preferredPrintingId: scPrinting.printingId }),
    ];

    const proxies = resolveProxyCards(deckCards, catalog, ["EN"]);

    expect(proxies).toHaveLength(1);
    expect(proxies[0]!.printingId).toBe(scPrinting.printingId);
    expect(proxies[0]!.imageFullUrl).toBe("/media/cards/sc-image-id-bb-full.webp");
  });

  it("prints the exact edition and quantity requested by a list entry", () => {
    const card = stubCard({ name: "Test Card" });
    const english = stubPrinting({ cardId: "card-1", setId: "set-1", language: "EN", card });
    const chinese = stubPrinting({ cardId: "card-1", setId: "set-1", language: "SC", card });
    const catalog = buildCatalog([stubSet({ id: "set-1" })], [english, chinese]);

    const proxies = resolveProxyCards([{ printingId: chinese.printingId, quantity: 3 }], catalog, [
      "EN",
    ]);

    expect(proxies.map((proxy) => proxy.printingId)).toEqual(
      Array.from({ length: 3 }, () => chinese.printingId),
    );
  });

  it("falls back to the matching English overnumbered art when the printing has no image", () => {
    const card = stubCard({ name: "Test Card" });
    const english = stubPrinting({
      cardId: "card-1",
      setId: "set-1",
      language: "EN",
      rarity: "common",
      finish: "normal",
      images: [{ imageId: "standard" }],
      card,
    });
    const overnumbered = stubPrinting({
      cardId: "card-1",
      setId: "set-1",
      shortCode: "OGN-299",
      language: "EN",
      isOvernumbered: true,
      images: [{ imageId: "numbered" }],
      card,
    });
    const french = stubPrinting({
      cardId: "card-1",
      setId: "set-1",
      shortCode: "OGN-299",
      language: "FR",
      isOvernumbered: true,
      images: [],
      card,
    });
    const catalog = buildCatalog([stubSet({ id: "set-1" })], [english, french, overnumbered]);
    const proxies = resolveProxyCards([{ printingId: french.printingId, quantity: 2 }], catalog, [
      "FR",
    ]);

    expect(proxies).toHaveLength(2);
    expect(proxies[0]).toMatchObject({
      printingId: french.printingId,
      imageFullUrl: null,
      fallbackImageFullUrl: "/media/cards/numbered-full.webp",
    });
  });

  it("respects the user language preference when no printing is pinned", () => {
    const card = stubCard({ slug: "RB1-002", name: "Lang Sensitive" });
    const scPrinting = stubPrinting({
      cardId: "card-2",
      setId: "set-2",
      shortCode: "RB1-002",
      language: "SC",
      images: [{ imageId: "sc-image-id-bb" }],
      card,
    });
    const frPrinting = stubPrinting({
      cardId: "card-2",
      setId: "set-2",
      shortCode: "RB1-002",
      language: "FR",
      images: [{ imageId: "fr-image-id-cc" }],
      card,
    });
    const enPrinting = stubPrinting({
      cardId: "card-2",
      setId: "set-2",
      shortCode: "RB1-002",
      language: "EN",
      images: [{ imageId: "en-image-id-aa" }],
      card,
    });
    const catalog = buildCatalog([stubSet({ id: "set-2" })], [scPrinting, frPrinting, enPrinting]);
    const deckCards = [stubDeckBuilderCard({ cardId: "card-2", preferredPrintingId: null })];

    const proxies = resolveProxyCards(deckCards, catalog, ["EN"]);

    expect(proxies[0]!.printingId).toBe(enPrinting.printingId);
    expect(proxies[0]!.imageFullUrl).toBe("/media/cards/en-image-id-aa-full.webp");
  });

  it("emits distinct printingIds for two deck rows pinned to different printings of the same card", () => {
    const card = stubCard({ slug: "RB1-003", name: "Twin" });
    const enPrinting = stubPrinting({
      cardId: "card-3",
      setId: "set-3",
      shortCode: "RB1-003",
      language: "EN",
      images: [{ imageId: "en-image-id-aa" }],
      card,
    });
    const scPrinting = stubPrinting({
      cardId: "card-3",
      setId: "set-3",
      shortCode: "RB1-003",
      language: "SC",
      images: [{ imageId: "sc-image-id-bb" }],
      card,
    });
    const catalog = buildCatalog([stubSet({ id: "set-3" })], [enPrinting, scPrinting]);
    const deckCards = [
      stubDeckBuilderCard({
        cardId: "card-3",
        zone: "main",
        quantity: 2,
        preferredPrintingId: enPrinting.printingId,
      }),
      stubDeckBuilderCard({
        cardId: "card-3",
        zone: "sideboard",
        quantity: 1,
        preferredPrintingId: scPrinting.printingId,
      }),
    ];

    const proxies = resolveProxyCards(deckCards, catalog, ["EN"]);

    expect(proxies).toHaveLength(3);
    expect(proxies.slice(0, 2).map((p) => p.printingId)).toEqual([
      enPrinting.printingId,
      enPrinting.printingId,
    ]);
    expect(proxies.slice(0, 2).map((p) => p.imageFullUrl)).toEqual([
      "/media/cards/en-image-id-aa-full.webp",
      "/media/cards/en-image-id-aa-full.webp",
    ]);
    expect(proxies[2]!.printingId).toBe(scPrinting.printingId);
    expect(proxies[2]!.imageFullUrl).toBe("/media/cards/sc-image-id-bb-full.webp");
  });

  it("composes with sortCardsLikeSidebar to print cards in sidebar order", () => {
    const legend = stubCard({ slug: "RB1-L", name: "legend", types: ["legend"] });
    const mainSpell = stubCard({ slug: "RB1-S", name: "Bolt", types: ["spell"], energy: 1 });
    const mainUnit = stubCard({ slug: "RB1-U", name: "Warrior", types: ["unit"], energy: 3 });
    const printings = [
      stubPrinting({ cardId: "card-legend", setId: "set-o", card: legend }),
      stubPrinting({ cardId: "card-spell", setId: "set-o", card: mainSpell }),
      stubPrinting({ cardId: "card-unit", setId: "set-o", card: mainUnit }),
    ];
    const catalog = buildCatalog([stubSet({ id: "set-o" })], printings);
    const zoneOrder = [
      "legend",
      "champion",
      "main",
      "battlefield",
      "runes",
      "sideboard",
      "overflow",
    ] as const;

    const deckCards = [
      stubDeckBuilderCard({
        cardId: "card-spell",
        zone: "main",
        cardType: "spell",
        energy: 1,
        cardName: "Bolt",
      }),
      stubDeckBuilderCard({
        cardId: "card-legend",
        zone: "legend",
        cardType: "legend",
        cardName: "legend",
      }),
      stubDeckBuilderCard({
        cardId: "card-unit",
        zone: "main",
        cardType: "unit",
        energy: 3,
        cardName: "Warrior",
      }),
    ];

    const ordered = sortCardsLikeSidebar(deckCards, [...zoneOrder]);
    const proxies = resolveProxyCards(ordered, catalog, ["EN"]);

    expect(proxies.map((p) => p.name)).toEqual(["legend", "Warrior", "Bolt"]);
  });
});

describe("proxyRenderKey", () => {
  it("keeps the two cards of a double-sided printing apart", () => {
    const base = { printingId: "pair" } as Parameters<typeof proxyRenderKey>[0];

    expect(proxyRenderKey({ ...base, cardId: "bird" })).not.toBe(
      proxyRenderKey({ ...base, cardId: "gold" }),
    );
  });
});

describe("prerenderImageCards", () => {
  const proxyCard = {
    cardId: "card-1",
    printingId: "printing-1",
    name: "Test Card",
    card: stubCard(),
    rarity: "common" as const,
    publicCode: "OGN-001",
    artist: "",
    flavorText: null,
    rulesText: null,
    effectText: null,
  };

  beforeEach(() => {
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => ({ drawImage: () => {} }),
        toDataURL: () => "data:image/png;base64,drawn",
      }),
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ["has no image", null],
    ["has an image that fails to load", "/media/cards/broken-full.webp"],
  ])("renders the fallback art when the printing %s", async (_case, imageFullUrl) => {
    const rendered = await prerenderImageCards([
      { ...proxyCard, imageFullUrl, fallbackImageFullUrl: "/media/cards/fallback-full.webp" },
    ]);

    expect(rendered.get("printing-1:card-1")).toEqual({
      dataUrl: "data:image/png;base64,drawn",
      rotated: false,
    });
  });

  it("leaves the card out when neither image loads", async () => {
    const rendered = await prerenderImageCards([
      {
        ...proxyCard,
        imageFullUrl: "/media/cards/broken-full.webp",
        fallbackImageFullUrl: "/media/cards/broken-fallback-full.webp",
      },
    ]);

    expect(rendered.size).toBe(0);
  });
});

describe("assembleProxyPdf", () => {
  const proxyCard = {
    cardId: "card-1",
    printingId: null,
    name: "沙漠皇帝",
    imageFullUrl: null,
    fallbackImageFullUrl: null,
    card: stubCard(),
    rarity: "common" as const,
    publicCode: "OGN-001",
    artist: "",
    flavorText: null,
    rulesText: null,
    effectText: null,
  };
  const options = {
    pageSize: "a4" as const,
    renderMode: "image" as const,
    cutLines: false,
    watermark: false,
  };

  it("names the file after the deck, told apart by the deck id when the name has no Latin letters", async () => {
    saved.length = 0;
    await assembleProxyPdf([proxyCard], new Map(), {
      ...options,
      source: { name: "Kai's Deck", kind: "deck" },
    });
    await assembleProxyPdf([proxyCard], new Map(), {
      ...options,
      source: { name: "沙漠皇帝", id: "019d6c25-b081-74b3-a901-64da4ae01dab", kind: "deck" },
    });
    expect(saved).toEqual(["kais-deck-proxies.pdf", "deck-4ae01dab-proxies.pdf"]);
  });
});
