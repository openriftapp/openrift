import { enumLabel } from "@openrift/shared/enum-label";
import { describe, expect, it } from "vitest";

import { buildSnapshot, CatalogCache, representativePrinting } from "./catalog-cache.js";
import {
  makeBotCard,
  makeCatalogResponse,
  makeInitResponse,
  makePricesResponse,
  makeBotPrinting,
} from "./test/factories.js";

describe("buildSnapshot", () => {
  it("reattaches map keys as ids on cards and printings", () => {
    const snapshot = buildSnapshot(
      makeCatalogResponse(
        [makeBotCard({ id: "c1" })],
        [makeBotPrinting({ printingId: "p1", cardId: "c1" })],
      ),
      makePricesResponse(),
      makeInitResponse(),
    );
    expect(snapshot.cards.map((c) => c.id)).toEqual(["c1"]);
    expect(snapshot.printingsByCardId.get("c1")?.map((p) => p.printingId)).toEqual(["p1"]);
  });

  it("gives side 2 its own fallback art and lists a card on both sides once", () => {
    const catalog = makeCatalogResponse(
      [makeBotCard({ id: "bird" }), makeBotCard({ id: "gold" })],
      [makeBotPrinting({ printingId: "pair", cardId: "bird" })],
    );
    const { side: _side, printingId: _id, ...sideFields } = makeBotPrinting({ cardId: "gold" });
    catalog.printings.pair = {
      ...catalog.printings.pair!,
      fallbackArtMode: "pinned",
      fallbackImageId: "img-pinned",
      side2: { ...sideFields, faceId: "face-gold" },
    } as never;
    const pair = buildSnapshot(catalog, makePricesResponse(), makeInitResponse());
    expect(pair.printingsByCardId.get("bird")?.[0]?.fallbackArtMode).toBe("pinned");
    expect(pair.printingsByCardId.get("gold")?.[0]?.fallbackArtMode).toBeUndefined();

    const buffCatalog = makeCatalogResponse(
      [makeBotCard({ id: "buff" })],
      [makeBotPrinting({ printingId: "rioter", cardId: "buff" })],
    );
    buffCatalog.printings.rioter = {
      ...buffCatalog.printings.rioter!,
      side2: { ...sideFields, cardId: "buff", faceId: "face-plain" },
    } as never;
    const buff = buildSnapshot(buffCatalog, makePricesResponse(), makeInitResponse());
    expect(buff.printingsByCardId.get("buff")?.map((p) => p.printingId)).toEqual(["rioter"]);
  });

  it("names a legend on the other side the way players do", () => {
    const catalog = makeCatalogResponse(
      [
        makeBotCard({ id: "bird", name: "Bird" }),
        makeBotCard({
          id: "azir",
          name: "Emperor of the Sands",
          types: ["legend"],
          tags: ["Azir"],
        }),
      ],
      [makeBotPrinting({ printingId: "pair", cardId: "bird" })],
    );
    const { side: _side, printingId: _id, ...sideFields } = makeBotPrinting({ cardId: "azir" });
    catalog.printings.pair = {
      ...catalog.printings.pair!,
      side2: { ...sideFields, faceId: "face-azir" },
    } as never;
    const pair = buildSnapshot(catalog, makePricesResponse(), makeInitResponse());
    expect(pair.printingsByCardId.get("bird")?.[0]?.pairedSide?.cardName).toBe(
      "Azir, Emperor of the Sands",
    );
  });

  it("groups printings per card sorted by canonical rank", () => {
    const snapshot = buildSnapshot(
      makeCatalogResponse(
        [makeBotCard({ id: "c1" })],
        [
          makeBotPrinting({ printingId: "p2", cardId: "c1", canonicalRank: 2 }),
          makeBotPrinting({ printingId: "p1", cardId: "c1", canonicalRank: 1 }),
        ],
      ),
      makePricesResponse(),
      makeInitResponse(),
    );
    expect(snapshot.printingsByCardId.get("c1")?.map((p) => p.printingId)).toEqual(["p1", "p2"]);
  });

  it("indexes sets by id and carries prices + currencies through", () => {
    const snapshot = buildSnapshot(
      makeCatalogResponse([makeBotCard()], [makeBotPrinting()]),
      makePricesResponse({ "printing-1": { tcgplayer: 452 } }),
      makeInitResponse(),
    );
    expect(snapshot.setsById.get("set-1")?.name).toBe("Origins");
    expect(snapshot.prices["printing-1"]).toEqual({ tcgplayer: 452 });
    expect(snapshot.currencies.tcgplayer).toBe("USD");
  });

  it("builds slug → label maps from the init enums", () => {
    const snapshot = buildSnapshot(
      makeCatalogResponse([makeBotCard()], [makeBotPrinting()]),
      makePricesResponse(),
      makeInitResponse(),
    );
    expect(enumLabel(snapshot.labels.cardTypes, "unit")).toBe("Unit");
    expect(enumLabel(snapshot.labels.superTypes, "champion")).toBe("Champion");
    expect(enumLabel(snapshot.labels.domains, "chaos")).toBe("Chaos");
  });

  it("handles an empty catalog", () => {
    const snapshot = buildSnapshot(
      makeCatalogResponse([], [], []),
      makePricesResponse(),
      makeInitResponse(),
    );
    expect(snapshot.cards).toEqual([]);
    expect(snapshot.printingsByCardId.size).toBe(0);
  });
});

describe("representativePrinting", () => {
  it("picks the lowest-ranked printing with a front image", () => {
    const snapshot = buildSnapshot(
      makeCatalogResponse(
        [makeBotCard({ id: "c1" })],
        [
          makeBotPrinting({ printingId: "p1", cardId: "c1", canonicalRank: 1, images: [] }),
          makeBotPrinting({ printingId: "p2", cardId: "c1", canonicalRank: 2 }),
        ],
      ),
      makePricesResponse(),
      makeInitResponse(),
    );
    expect(representativePrinting(snapshot, "c1")?.printingId).toBe("p2");
  });

  it("returns undefined for a card without printings", () => {
    const snapshot = buildSnapshot(
      makeCatalogResponse([makeBotCard({ id: "c1" })], []),
      makePricesResponse(),
      makeInitResponse(),
    );
    expect(representativePrinting(snapshot, "c1")).toBeUndefined();
  });
});

describe("CatalogCache", () => {
  it("starts without a snapshot and exposes one after refresh", async () => {
    const cache = new CatalogCache({
      fetchCatalog: () =>
        Promise.resolve(makeCatalogResponse([makeBotCard()], [makeBotPrinting()])),
      fetchInit: () => Promise.resolve(makeInitResponse()),
      fetchPrices: () => Promise.resolve(makePricesResponse()),
    });
    expect(cache.snapshot).toBeNull();
    await cache.refresh();
    expect(cache.snapshot?.cards).toHaveLength(1);
  });

  it("keeps the previous snapshot when a refresh fails", async () => {
    let calls = 0;
    const cache = new CatalogCache({
      fetchCatalog: () => {
        calls += 1;
        return calls === 1
          ? Promise.resolve(makeCatalogResponse([makeBotCard()], [makeBotPrinting()]))
          : Promise.reject(new Error("api down"));
      },
      fetchInit: () => Promise.resolve(makeInitResponse()),
      fetchPrices: () => Promise.resolve(makePricesResponse()),
    });
    await cache.refresh();
    const before = cache.snapshot;
    await expect(cache.refresh()).rejects.toThrow("api down");
    expect(cache.snapshot).toBe(before);
  });
});
