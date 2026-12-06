import type { Printing } from "@openrift/shared/types/catalog";
import { describe, expect, it } from "vitest";

import {
  buildScanPrintingIndex,
  printingsByCardId,
  resolveBoardRead,
  resolveLock,
} from "@/features/scan/lib/scan-resolve";
import { stubPrinting } from "@/test/factories";

function stubBank(artKeys: Record<string, string>): { artKeys: Map<string, string> } {
  return { artKeys: new Map(Object.entries(artKeys)) };
}

function withImage(printing: Printing, imageId: string): Printing {
  return { ...printing, images: [{ imageId }] };
}

describe("buildScanPrintingIndex", () => {
  it("maps every image id to its printings and groups keys by artwork", () => {
    const normal = withImage(stubPrinting({ printingId: "p1", finish: "normal" }), "img-a");
    const foil = withImage(stubPrinting({ printingId: "p2", finish: "foil" }), "img-a");
    const other = withImage(stubPrinting({ printingId: "p3" }), "img-b");
    const index = buildScanPrintingIndex(
      [normal, foil, other],
      stubBank({ "img-a": "art-1", "img-b": "art-2" }),
    );
    expect(index.byImageId.get("img-a")).toEqual([normal, foil]);
    expect(index.byImageId.get("img-b")).toEqual([other]);
    expect(index.keysByArtKey.get("art-1")).toEqual(["img-a"]);
  });

  it("collects several keys of one artwork", () => {
    const index = buildScanPrintingIndex(
      [],
      stubBank({ "img-en": "art-1", "img-de": "art-1", "img-x": "art-2" }),
    );
    expect(index.keysByArtKey.get("art-1")).toEqual(["img-en", "img-de"]);
  });
});

describe("resolveLock", () => {
  const lock = (key: string, resolved: boolean) => ({ key, artKey: "art-1", resolved });

  it("auto-adds the only printing of a resolved lock", () => {
    const printing = withImage(stubPrinting({ printingId: "p1" }), "img-a");
    const index = buildScanPrintingIndex([printing], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", true), index);
    expect(resolution).toEqual({ kind: "auto", printing, finishSiblings: [] });
  });

  it("asks which printing when a scanned side is on two double-sided printings", () => {
    const shared = { shortCode: "SGN-T01", cardId: "bird", faceId: "face-bird" };
    const withGold = withImage(
      stubPrinting({
        printingId: "p-gold",
        ...shared,
        pairedSide: {
          faceId: "face-gold",
          cardId: "gold",
          cardName: "Gold",
          cardSlug: "gold",
          shortCode: "T05",
        },
      }),
      "img-bird",
    );
    const withBrush = withImage(
      stubPrinting({
        printingId: "p-brush",
        ...shared,
        pairedSide: {
          faceId: "face-brush",
          cardId: "brush",
          cardName: "Brush",
          cardSlug: "brush",
          shortCode: "T06",
        },
      }),
      "img-bird",
    );
    const index = buildScanPrintingIndex([withGold, withBrush], stubBank({ "img-bird": "art-1" }));
    const resolution = resolveLock(lock("img-bird", true), index);
    expect(resolution.kind).toBe("picker");
  });

  it("auto-adds the normal finish of a finish-only group and lists the foil sibling", () => {
    const shared = { shortCode: "OGN-001", cardId: "card-1" };
    const foil = withImage(
      stubPrinting({ printingId: "p-foil", finish: "foil", ...shared }),
      "img-a",
    );
    const normal = withImage(
      stubPrinting({ printingId: "p-normal", finish: "normal", ...shared }),
      "img-a",
    );
    const index = buildScanPrintingIndex([foil, normal], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", true), index);
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-normal");
      expect(resolution.finishSiblings.map((sibling) => sibling.printingId)).toEqual(["p-foil"]);
    }
  });

  it("falls back to canonical rank when the group has no normal finish", () => {
    const shared = { shortCode: "OGN-002", cardId: "card-2" };
    const metal = withImage(
      stubPrinting({ printingId: "p-metal", finish: "metal", canonicalRank: 2, ...shared }),
      "img-a",
    );
    const foil = withImage(
      stubPrinting({ printingId: "p-foil", finish: "foil", canonicalRank: 1, ...shared }),
      "img-a",
    );
    const index = buildScanPrintingIndex([metal, foil], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", true), index);
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-foil");
    }
  });

  it("auto-adds the standard printing of a resolved lock whose render an oversized one shares", () => {
    const standard = withImage(
      stubPrinting({ printingId: "p-std", shortCode: "OGN-003", size: "standard" }),
      "img-a",
    );
    const oversized = withImage(
      stubPrinting({ printingId: "p-big", shortCode: "OGN-003", size: "oversized" }),
      "img-a",
    );
    const index = buildScanPrintingIndex([standard, oversized], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", true), index);
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-std");
    }
  });

  it("sends a resolved lock to the picker when an overnumbered sibling shares the render", () => {
    const inTotal = withImage(
      stubPrinting({ printingId: "p-in", shortCode: "OGN-003", isOvernumbered: false }),
      "img-a",
    );
    const overnumbered = withImage(
      stubPrinting({ printingId: "p-over", shortCode: "OGN-303", isOvernumbered: true }),
      "img-a",
    );
    const index = buildScanPrintingIndex([inTotal, overnumbered], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", true), index);
    expect(resolution.kind).toBe("picker");
    if (resolution.kind === "picker") {
      expect(resolution.candidates).toHaveLength(2);
    }
  });

  it("offers every printing of every render of the artwork for an unresolved lock", () => {
    const en = withImage(stubPrinting({ printingId: "p-en", language: "EN" }), "img-en");
    const de = withImage(stubPrinting({ printingId: "p-de", language: "DE" }), "img-de");
    const index = buildScanPrintingIndex(
      [en, de],
      stubBank({ "img-en": "art-1", "img-de": "art-1" }),
    );
    const resolution = resolveLock(lock("img-en", false), index);
    expect(resolution.kind).toBe("picker");
    if (resolution.kind === "picker") {
      expect(resolution.candidates.map((candidate) => candidate.printingId)).toEqual([
        "p-de",
        "p-en",
      ]);
    }
  });

  it("resolves a language-only ambiguity to the preferred language", () => {
    const shared = { shortCode: "OGN-006", cardId: "card-6" };
    const en = withImage(stubPrinting({ printingId: "p-en", language: "EN", ...shared }), "img-en");
    const sc = withImage(stubPrinting({ printingId: "p-sc", language: "SC", ...shared }), "img-sc");
    const index = buildScanPrintingIndex(
      [en, sc],
      stubBank({ "img-en": "art-1", "img-sc": "art-1" }),
    );
    const resolution = resolveLock(lock("img-en", false), index, "EN");
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-en");
    }
  });

  it("keeps the finish default and siblings within the preferred language", () => {
    const shared = { shortCode: "OGN-007", cardId: "card-7" };
    const enFoil = withImage(
      stubPrinting({ printingId: "p-en-foil", finish: "foil", language: "EN", ...shared }),
      "img-en",
    );
    const enNormal = withImage(
      stubPrinting({ printingId: "p-en-normal", finish: "normal", language: "EN", ...shared }),
      "img-en",
    );
    const sc = withImage(
      stubPrinting({ printingId: "p-sc", finish: "normal", language: "SC", ...shared }),
      "img-sc",
    );
    const index = buildScanPrintingIndex(
      [enFoil, enNormal, sc],
      stubBank({ "img-en": "art-1", "img-sc": "art-1" }),
    );
    const resolution = resolveLock(lock("img-en", false), index, "EN");
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-en-normal");
      expect(resolution.finishSiblings.map((sibling) => sibling.printingId)).toEqual(["p-en-foil"]);
    }
  });

  it("still asks when the preferred language is not among the candidates", () => {
    const shared = { shortCode: "OGN-008", cardId: "card-8" };
    const sc = withImage(stubPrinting({ printingId: "p-sc", language: "SC", ...shared }), "img-sc");
    const de = withImage(stubPrinting({ printingId: "p-de", language: "DE", ...shared }), "img-de");
    const index = buildScanPrintingIndex(
      [sc, de],
      stubBank({ "img-sc": "art-1", "img-de": "art-1" }),
    );
    expect(resolveLock(lock("img-sc", false), index, "EN").kind).toBe("picker");
  });

  it("still asks when more than the language separates the candidates", () => {
    const en = withImage(
      stubPrinting({ printingId: "p-en", language: "EN", shortCode: "OGN-009", cardId: "card-9" }),
      "img-en",
    );
    const enAlt = withImage(
      stubPrinting({
        printingId: "p-en-alt",
        language: "EN",
        shortCode: "ALT-009",
        cardId: "card-9",
      }),
      "img-en",
    );
    const sc = withImage(
      stubPrinting({ printingId: "p-sc", language: "SC", shortCode: "OGN-009", cardId: "card-9" }),
      "img-sc",
    );
    const index = buildScanPrintingIndex(
      [en, enAlt, sc],
      stubBank({ "img-en": "art-1", "img-sc": "art-1" }),
    );
    expect(resolveLock(lock("img-en", false), index, "EN").kind).toBe("picker");
  });

  it("overrides a resolved lock's language with the stated one", () => {
    const shared = { shortCode: "OGN-010", cardId: "card-10" };
    const sc = withImage(stubPrinting({ printingId: "p-sc", language: "SC", ...shared }), "img-sc");
    const en = withImage(stubPrinting({ printingId: "p-en", language: "EN", ...shared }), "img-en");
    const index = buildScanPrintingIndex(
      [sc, en],
      stubBank({ "img-sc": "art-1", "img-en": "art-1" }),
    );
    const resolution = resolveLock(lock("img-sc", true), index, "EN");
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-en");
    }
  });

  it("keeps the engine's language read when no language is stated", () => {
    const shared = { shortCode: "OGN-010", cardId: "card-10" };
    const sc = withImage(stubPrinting({ printingId: "p-sc", language: "SC", ...shared }), "img-sc");
    const en = withImage(stubPrinting({ printingId: "p-en", language: "EN", ...shared }), "img-en");
    const index = buildScanPrintingIndex(
      [sc, en],
      stubBank({ "img-sc": "art-1", "img-en": "art-1" }),
    );
    const resolution = resolveLock(lock("img-sc", true), index);
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-sc");
    }
  });

  it("keeps the engine's pick when the stated language has no such printing", () => {
    const shared = { shortCode: "OGN-011", cardId: "card-11" };
    const sc = withImage(stubPrinting({ printingId: "p-sc", language: "SC", ...shared }), "img-sc");
    const de = withImage(stubPrinting({ printingId: "p-de", language: "DE", ...shared }), "img-de");
    const index = buildScanPrintingIndex(
      [sc, de],
      stubBank({ "img-sc": "art-1", "img-de": "art-1" }),
    );
    const resolution = resolveLock(lock("img-sc", true), index, "EN");
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-sc");
    }
  });

  it("auto-adds the unmarked printing when a promo stamp is the only other difference", () => {
    const shared = { shortCode: "OGN-012", cardId: "card-12" };
    const normal = withImage(stubPrinting({ printingId: "p-normal", ...shared }), "img-a");
    const foil = withImage(
      stubPrinting({ printingId: "p-foil", finish: "foil", ...shared }),
      "img-a",
    );
    const promo = withImage(
      stubPrinting({
        printingId: "p-promo",
        finish: "foil",
        markers: [{ id: "m-promo", slug: "promo", label: "Promo", description: null }],
        ...shared,
      }),
      "img-a",
    );
    const index = buildScanPrintingIndex([normal, foil, promo], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", false), index, "EN");
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-normal");
      expect(resolution.finishSiblings.map((sibling) => sibling.printingId)).toEqual(["p-foil"]);
    }
  });

  it("settles markers and language together", () => {
    const shared = { shortCode: "OGN-013", cardId: "card-13" };
    const en = withImage(stubPrinting({ printingId: "p-en", language: "EN", ...shared }), "img-en");
    const enPromo = withImage(
      stubPrinting({
        printingId: "p-en-promo",
        language: "EN",
        markers: [{ id: "m-promo", slug: "promo", label: "Promo", description: null }],
        ...shared,
      }),
      "img-en",
    );
    const sc = withImage(stubPrinting({ printingId: "p-sc", language: "SC", ...shared }), "img-sc");
    const index = buildScanPrintingIndex(
      [en, enPromo, sc],
      stubBank({ "img-en": "art-1", "img-sc": "art-1" }),
    );
    const resolution = resolveLock(lock("img-en", false), index, "EN");
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-en");
    }
  });

  it("auto-adds the standard printing when an oversized one shares its code", () => {
    const shared = { shortCode: "OGN-279", cardId: "card-279" };
    const standard = withImage(stubPrinting({ printingId: "p-standard", ...shared }), "img-a");
    const oversized = withImage(
      stubPrinting({ printingId: "p-oversized", size: "oversized", ...shared }),
      "img-a",
    );
    const index = buildScanPrintingIndex([standard, oversized], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", false), index, "EN");
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-standard");
    }
  });

  it("auto-adds an oversized printing when the artwork has no standard one", () => {
    const shared = { shortCode: "OGN-280", cardId: "card-280", size: "oversized" as const };
    const oversized = withImage(stubPrinting({ printingId: "p-oversized", ...shared }), "img-a");
    const foil = withImage(
      stubPrinting({ printingId: "p-oversized-foil", finish: "foil", ...shared }),
      "img-a",
    );
    const index = buildScanPrintingIndex([oversized, foil], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", false), index, "EN");
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-oversized");
    }
  });

  it("still asks between unmarked printings from different sets", () => {
    const promo = { id: "m-promo", slug: "promo", label: "Promo", description: null };
    const printings = [
      stubPrinting({ printingId: "p-ogn", shortCode: "OGN-214a", cardId: "card-rune" }),
      stubPrinting({ printingId: "p-sfd", shortCode: "SFD-R06a", cardId: "card-rune" }),
      stubPrinting({
        printingId: "p-sfd-promo",
        shortCode: "SFD-R06b",
        cardId: "card-rune",
        markers: [promo],
      }),
    ].map((printing) => withImage(printing, "img-a"));
    const index = buildScanPrintingIndex(printings, stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", false), index, "EN");
    expect(resolution.kind).toBe("picker");
  });

  it("auto-adds the unmarked printing when the marked variant is from another set", () => {
    const promo = withImage(
      stubPrinting({
        printingId: "p-promo",
        shortCode: "PRM-001",
        cardId: "card-14",
        markers: [{ id: "m-promo", slug: "promo", label: "Promo", description: null }],
      }),
      "img-a",
    );
    const normal = withImage(
      stubPrinting({ printingId: "p-normal", shortCode: "OGN-014", cardId: "card-14" }),
      "img-a",
    );
    const index = buildScanPrintingIndex([promo, normal], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", false), index, "EN");
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-normal");
    }
  });

  it("auto-adds an unresolved lock whose artwork has only one printing anyway", () => {
    const only = withImage(stubPrinting({ printingId: "p1" }), "img-a");
    const index = buildScanPrintingIndex([only], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", false), index);
    expect(resolution).toEqual({ kind: "auto", printing: only, finishSiblings: [] });
  });

  it("auto-adds the normal finish for an unresolved single-render artwork with a foil pair", () => {
    const shared = { shortCode: "OGN-005", cardId: "card-5" };
    const normal = withImage(
      stubPrinting({ printingId: "p-normal", finish: "normal", ...shared }),
      "img-a",
    );
    const foil = withImage(
      stubPrinting({ printingId: "p-foil", finish: "foil", ...shared }),
      "img-a",
    );
    const index = buildScanPrintingIndex([normal, foil], stubBank({ "img-a": "art-1" }));
    const resolution = resolveLock(lock("img-a", false), index);
    expect(resolution.kind).toBe("auto");
    if (resolution.kind === "auto") {
      expect(resolution.printing.printingId).toBe("p-normal");
      expect(resolution.finishSiblings.map((sibling) => sibling.printingId)).toEqual(["p-foil"]);
    }
  });

  it("reports unknown when the catalog has no printing for the render", () => {
    const index = buildScanPrintingIndex([], stubBank({ "img-a": "art-1" }));
    expect(resolveLock(lock("img-a", true), index)).toEqual({ kind: "unknown" });
    expect(resolveLock(lock("img-a", false), index)).toEqual({ kind: "unknown" });
  });

  describe("a printing without an image", () => {
    const shared = { shortCode: "OGN-020", cardId: "card-20" };
    const en = withImage(stubPrinting({ printingId: "p-en", language: "EN", ...shared }), "img-en");
    const sc = withImage(stubPrinting({ printingId: "p-sc", language: "SC", ...shared }), "img-sc");
    const fr = stubPrinting({ printingId: "p-fr", language: "FR", images: [], ...shared });
    const bank = stubBank({ "img-en": "art-1", "img-sc": "art-1" });

    it("is added for an unresolved lock", () => {
      const index = buildScanPrintingIndex([en, sc, fr], bank);
      const resolution = resolveLock(lock("img-en", false), index, "FR");
      expect(resolution.kind).toBe("auto");
      if (resolution.kind === "auto") {
        expect(resolution.printing.printingId).toBe("p-fr");
      }
    });

    it("replaces the engine's pick on a resolved lock", () => {
      const index = buildScanPrintingIndex([en, sc, fr], bank);
      const resolution = resolveLock(lock("img-en", true), index, "FR");
      expect(resolution.kind).toBe("auto");
      if (resolution.kind === "auto") {
        expect(resolution.printing.printingId).toBe("p-fr");
      }
    });

    it("is offered in the picker when more than the language separates the candidates", () => {
      const alt = { shortCode: "ALT-020", cardId: "card-20" };
      const enAlt = withImage(
        stubPrinting({ printingId: "p-en-alt", language: "EN", ...alt }),
        "img-en-alt",
      );
      const frAlt = stubPrinting({ printingId: "p-fr-alt", language: "FR", images: [], ...alt });
      const index = buildScanPrintingIndex(
        [en, enAlt, fr, frAlt],
        stubBank({ "img-en": "art-1", "img-en-alt": "art-1" }),
      );
      const resolution = resolveLock(lock("img-en", false), index, "FR");
      expect(resolution.kind).toBe("picker");
      if (resolution.kind === "picker") {
        expect(resolution.candidates.map((candidate) => candidate.printingId)).toEqual([
          "p-en-alt",
          "p-en",
          "p-fr-alt",
          "p-fr",
        ]);
      }
    });

    it("is offered in the picker when no language is stated", () => {
      const index = buildScanPrintingIndex([en, sc, fr], bank);
      const resolution = resolveLock(lock("img-en", false), index);
      expect(resolution.kind).toBe("picker");
      if (resolution.kind === "picker") {
        expect(resolution.candidates.map((candidate) => candidate.printingId)).toEqual([
          "p-en",
          "p-fr",
          "p-sc",
        ]);
      }
    });

    it("is found for a double-sided printing", () => {
      const back = (faceId: string) => ({
        faceId,
        cardId: "card-21",
        cardName: "Rune",
        cardSlug: "rune",
        shortCode: "OGN-021b",
      });
      const enFront = withImage(
        stubPrinting({
          printingId: "p-en-ds",
          language: "EN",
          shortCode: "OGN-021",
          cardId: "card-21",
          pairedSide: back("face-en-back"),
        }),
        "img-en-ds",
      );
      const frFront = stubPrinting({
        printingId: "p-fr-ds",
        language: "FR",
        shortCode: "OGN-021",
        cardId: "card-21",
        images: [],
        pairedSide: back("face-fr-back"),
      });
      const index = buildScanPrintingIndex([enFront, frFront], stubBank({ "img-en-ds": "art-1" }));
      const resolution = resolveLock(lock("img-en-ds", true), index, "FR");
      expect(resolution.kind).toBe("auto");
      if (resolution.kind === "auto") {
        expect(resolution.printing.printingId).toBe("p-fr-ds");
      }
    });

    it("does not turn a plain scan into the only stamped one in that language", () => {
      const promo = { id: "m-promo", slug: "promo", label: "Promo", description: null };
      const enStamped = withImage(
        stubPrinting({ printingId: "p-en-promo", language: "EN", markers: [promo], ...shared }),
        "img-en",
      );
      const frStamped = stubPrinting({
        printingId: "p-fr-promo",
        language: "FR",
        markers: [promo],
        images: [],
        ...shared,
      });
      const index = buildScanPrintingIndex(
        [en, enStamped, frStamped],
        stubBank({ "img-en": "art-1" }),
      );
      const resolution = resolveLock(lock("img-en", true), index, "FR");
      expect(resolution.kind).toBe("auto");
      if (resolution.kind === "auto") {
        expect(resolution.printing.printingId).toBe("p-en");
      }
    });

    it("is offered when a board read is unsure between cards", () => {
      const other = withImage(
        stubPrinting({ printingId: "p-other", shortCode: "OGN-022", cardId: "card-22" }),
        "img-other",
      );
      const artKeys: Record<string, string> = { "img-en": "art-1", "img-other": "art-2" };
      const index = buildScanPrintingIndex([en, fr, other], stubBank(artKeys));
      const result = resolveBoardRead(
        [{ key: "img-en", artKey: "art-1", resolved: false, alternatives: ["img-other"] }],
        index,
        (key) => artKeys[key] ?? key,
      );
      expect(
        result.pickers[0]?.candidates.map((printing) => printing.printingId).toSorted(),
      ).toEqual(["p-en", "p-fr", "p-other"]);
    });

    it("does not stop an add when no language is stated", () => {
      const index = buildScanPrintingIndex([en, fr], stubBank({ "img-en": "art-1" }));
      const resolution = resolveLock(lock("img-en", false), index);
      expect(resolution.kind).toBe("auto");
      if (resolution.kind === "auto") {
        expect(resolution.printing.printingId).toBe("p-en");
      }
    });
  });
});

describe("printingsByCardId", () => {
  it("groups every printing of a card together, whatever sets them apart", () => {
    const normal = stubPrinting({ printingId: "p-normal", cardId: "card-4", shortCode: "OGN-004" });
    const german = stubPrinting({
      printingId: "p-de",
      cardId: "card-4",
      shortCode: "OGN-004",
      language: "DE",
    });
    const promo = stubPrinting({ printingId: "p-promo", cardId: "card-4", shortCode: "OGN-004-P" });
    const other = stubPrinting({ printingId: "p-other", cardId: "card-9" });
    const byCard = printingsByCardId([normal, german, promo, other]);
    expect(byCard.get("card-4")?.map((printing) => printing.printingId)).toEqual([
      "p-normal",
      "p-de",
      "p-promo",
    ]);
    expect(byCard.get("card-9")?.map((printing) => printing.printingId)).toEqual(["p-other"]);
  });
});

describe("resolveBoardRead", () => {
  const ahri = withImage(
    stubPrinting({ printingId: "p-ahri", cardId: "c-ahri", shortCode: "OGN-066" }),
    "img-ahri",
  );
  const teemo = withImage(
    stubPrinting({ printingId: "p-teemo", cardId: "c-teemo", shortCode: "OGN-100" }),
    "img-teemo",
  );
  const artKeys = { "img-ahri": "art-ahri", "img-teemo": "art-teemo" };
  const index = buildScanPrintingIndex([ahri, teemo], stubBank(artKeys));
  const artKeyOf = (key: string) => artKeys[key as keyof typeof artKeys] ?? key;

  it("adds confident cards straight away", () => {
    const result = resolveBoardRead(
      [{ key: "img-ahri", artKey: "art-ahri", resolved: false, alternatives: [] }],
      index,
      artKeyOf,
    );
    expect(result.added.map((printing) => printing.printingId)).toEqual(["p-ahri"]);
    expect(result.pickers).toEqual([]);
  });

  it("asks about an uncertain card with every card it could be", () => {
    const result = resolveBoardRead(
      [
        {
          key: "img-ahri",
          artKey: "art-ahri",
          resolved: false,
          alternatives: ["img-teemo"],
        },
      ],
      index,
      artKeyOf,
    );
    expect(result.added).toEqual([]);
    expect(result.pickers[0]?.candidates.map((printing) => printing.printingId).toSorted()).toEqual(
      ["p-ahri", "p-teemo"],
    );
  });

  it("reports cards the catalog does not know", () => {
    const result = resolveBoardRead(
      [
        {
          key: "img-missing",
          artKey: "art-missing",
          resolved: false,
          alternatives: [],
        },
      ],
      index,
      artKeyOf,
    );
    expect(result.unknownKeys).toEqual(["img-missing"]);
  });
});
