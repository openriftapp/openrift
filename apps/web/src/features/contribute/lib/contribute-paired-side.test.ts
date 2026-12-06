import { describe, expect, it } from "vitest";

import {
  compareSideCodes,
  pairableSides,
  sharesCode,
} from "@/features/contribute/lib/contribute-paired-side";
import { stubCard, stubPrinting } from "@/test/factories";

const buff = { id: "card-buff", ...stubCard({ name: "Buff" }) };
const bomb = { id: "card-bomb", ...stubCard({ name: "Bomb" }) };
const cardsById = { [buff.id]: buff, [bomb.id]: bomb };

function side(overrides: Parameters<typeof stubPrinting>[0]) {
  return stubPrinting({ setSlug: "RAD", language: "EN", finish: "normal", ...overrides });
}

describe("pairableSides", () => {
  it("lists each side in the set and language once, sorted by code", () => {
    const printings = [
      side({ faceId: "face-bomb", cardId: bomb.id, publicCode: "RAD-T02-EN" }),
      side({ faceId: "face-buff", cardId: buff.id, publicCode: "RAD-T03-EN" }),
      side({ faceId: "face-buff", cardId: buff.id, publicCode: "RAD-T03-EN" }),
    ];
    expect(pairableSides(printings, cardsById, { setSlug: "RAD", language: "EN" })).toEqual([
      { faceId: "face-bomb", cardName: "Bomb", publicCode: "RAD-T02-EN", finish: "normal" },
      { faceId: "face-buff", cardName: "Buff", publicCode: "RAD-T03-EN", finish: "normal" },
    ]);
  });

  it("leaves out other sets and other languages", () => {
    const printings = [
      side({ faceId: "face-sc", cardId: buff.id, language: "SC" }),
      side({ faceId: "face-sfd", cardId: buff.id, setSlug: "SFD" }),
    ];
    expect(pairableSides(printings, cardsById, { setSlug: "RAD", language: "EN" })).toEqual([]);
  });

  it("leaves out the side being added", () => {
    const printings = [
      side({
        faceId: "face-gold",
        cardId: bomb.id,
        shortCode: "RAD-T05",
        publicCode: "RAD-T05-EN",
      }),
      side({
        faceId: "face-buff",
        cardId: buff.id,
        shortCode: "RAD-T03",
        publicCode: "RAD-T03-EN",
      }),
    ];
    const options = pairableSides(printings, cardsById, {
      setSlug: "RAD",
      language: "EN",
      publicCode: "rad-t05",
    });
    expect(options.map((option) => option.faceId)).toEqual(["face-buff"]);
  });

  it("lists only tokens when asked to", () => {
    const token = { id: "card-token", ...stubCard({ name: "Sprite", superTypes: ["token"] }) };
    const printings = [
      side({ faceId: "face-buff", cardId: buff.id }),
      side({ faceId: "face-sprite", cardId: token.id }),
    ];
    const options = pairableSides(
      printings,
      { ...cardsById, [token.id]: token },
      { setSlug: "RAD", language: "EN", tokensOnly: true },
    );
    expect(options.map((option) => option.faceId)).toEqual(["face-sprite"]);
  });

  it("reads a missing language as English", () => {
    const printings = [side({ faceId: "face-buff", cardId: buff.id })];
    expect(pairableSides(printings, cardsById, { setSlug: "RAD", language: null })).toHaveLength(1);
  });

  it("offers nothing until the set is known", () => {
    const printings = [side({ faceId: "face-buff", cardId: buff.id })];
    expect(pairableSides(printings, cardsById, { setSlug: null, language: "EN" })).toEqual([]);
  });
});

describe("sharesCode", () => {
  it("matches codes that differ only in the collector suffix and case", () => {
    expect(sharesCode("RAD-T05-EN", "rad-t05-en")).toBe(true);
    expect(sharesCode("OGN-066/298", "OGN-066")).toBe(true);
  });

  it("matches a code typed with spaces against the catalog's spelling", () => {
    expect(sharesCode("OGN 066 / 298", "OGN-066")).toBe(true);
  });

  it("tells different codes and a missing code apart", () => {
    expect(sharesCode("RAD-T05-EN", "RAD-T07-EN")).toBe(false);
    expect(sharesCode(null, null)).toBe(false);
  });
});

describe("compareSideCodes", () => {
  it("orders sides by their short code, whatever the suffix or case", () => {
    expect(compareSideCodes("rad-t07-en", "RAD-T05")).toBeGreaterThan(0);
    expect(compareSideCodes("RAD-T05-EN", "rad-t07")).toBeLessThan(0);
    expect(compareSideCodes("OGN-066/298", "ogn-066")).toBe(0);
  });
});
