import { beforeEach, describe, expect, it } from "vitest";

import { makeAdminPrinting, makeCandidatePrinting, resetIdCounter } from "@/test/factories";

import {
  buildPrintingFieldsFromCandidate,
  candidateRowSummary,
  missingPrintingFields,
  pairedFace,
  printingAsAccepted,
  pairedSideFromCandidate,
  summarizeCandidatePrinting,
  withExistingSideFields,
} from "./printing-fields";

beforeEach(() => {
  resetIdCounter();
});

describe("buildPrintingFieldsFromCandidate", () => {
  it("carries the candidate's values across", () => {
    const candidate = makeCandidatePrinting({
      shortCode: "OGN-042",
      artist: "Riot Artist",
      publicCode: "OGN-042/300",
      markerSlugs: ["prerelease"],
    });
    const fields = buildPrintingFieldsFromCandidate(candidate);
    expect(fields.shortCode).toBe("OGN-042");
    expect(fields.artist).toBe("Riot Artist");
    expect(fields.publicCode).toBe("OGN-042/300");
    expect(fields.markerSlugs).toEqual(["prerelease"]);
  });

  it("omits blank optional fields rather than sending null", () => {
    const candidate = makeCandidatePrinting({ flavorText: null, printedName: null, size: null });
    const fields = buildPrintingFieldsFromCandidate(candidate) as Record<string, unknown>;
    expect("flavorText" in fields).toBe(false);
    expect("printedName" in fields).toBe(false);
    expect("size" in fields).toBe(false);
  });

  it("lets an override win over the candidate", () => {
    const candidate = makeCandidatePrinting({ rarity: "common" });
    const fields = buildPrintingFieldsFromCandidate(candidate, { rarity: "epic" });
    expect(fields.rarity).toBe("epic");
  });

  it("infers a missing finish from the rarity, an overridden one included", () => {
    const candidate = makeCandidatePrinting({ finish: null, rarity: "common" });
    expect(buildPrintingFieldsFromCandidate(candidate).finish).toBe("normal");
    expect(buildPrintingFieldsFromCandidate(candidate, { rarity: "rare" }).finish).toBe("foil");
  });
});

describe("missingPrintingFields", () => {
  it("is empty for a complete candidate", () => {
    expect(
      missingPrintingFields(buildPrintingFieldsFromCandidate(makeCandidatePrinting())),
    ).toEqual([]);
  });

  it("names each blank required field", () => {
    const candidate = makeCandidatePrinting({ artist: null, publicCode: null, setId: null });
    expect(missingPrintingFields(buildPrintingFieldsFromCandidate(candidate))).toEqual([
      "artist",
      "publicCode",
    ]);
  });

  it("misses the finish only when the rarity cannot supply it", () => {
    const inferred = makeCandidatePrinting({ finish: null, rarity: "epic" });
    expect(missingPrintingFields(buildPrintingFieldsFromCandidate(inferred))).toEqual([]);
    const blank = makeCandidatePrinting({ finish: null, rarity: null });
    expect(missingPrintingFields(buildPrintingFieldsFromCandidate(blank))).toEqual([
      "rarity",
      "finish",
    ]);
  });

  it("misses the set when neither code names one", () => {
    const candidate = makeCandidatePrinting({ setId: null, shortCode: "", publicCode: "" });
    expect(missingPrintingFields(buildPrintingFieldsFromCandidate(candidate))).toContain("setId");
  });

  it("reads the short code and the set off the public code", () => {
    const candidate = makeCandidatePrinting({
      setId: null,
      shortCode: "whatever-the-source-called-it",
      publicCode: "VEN-R06b-EN-P",
    });
    const fields = buildPrintingFieldsFromCandidate(candidate);

    expect(fields.shortCode).toBe("VEN-R06b");
    expect(fields.setId).toBe("VEN");
  });

  it("falls back to the source's short code when it sent no public code", () => {
    const candidate = makeCandidatePrinting({ publicCode: "", shortCode: "SGN-T01" });
    const fields = buildPrintingFieldsFromCandidate(candidate);

    expect(fields.shortCode).toBe("SGN-T01");
    expect(fields.setId).toBe("SGN");
  });
});

describe("pairedFace", () => {
  it("takes the other side a candidate of the group names", () => {
    const plain = makeCandidatePrinting({ id: "a" });
    const paired = makeCandidatePrinting({
      id: "b",
      pairedSide: {
        candidatePrintingId: "cp-paired",
        faceId: "face-buff",
        cardId: null,
        cardName: "Buff",
        cardSlug: "buff",
        publicCode: "T03",
        imageUrl: null,
        printedRulesText: null,
        artist: null,
        rarity: null,
        printedName: null,
        printedEffectText: null,
        flavorText: null,
        artVariant: null,
        isSigned: null,
        isOvernumbered: null,
        markerSlugs: [],
        printedYear: null,
      },
    });
    expect(pairedFace([plain, paired], ["a", "b"])).toEqual({ faceId: "face-buff" });
    expect(pairedFace([plain, paired], ["a"])).toBeUndefined();
  });
});

describe("withExistingSideFields", () => {
  const pairedSide = {
    candidatePrintingId: "cp-paired",
    faceId: "face-buff",
    cardId: null,
    cardName: "Buff",
    cardSlug: "buff",
    publicCode: "RAD-T03-EN",
    imageUrl: null,
    printedRulesText: null,
    artist: null,
    rarity: null,
    printedName: null,
    printedEffectText: null,
    flavorText: null,
    artVariant: null,
    isSigned: null,
    isOvernumbered: null,
    markerSlugs: [],
    printedYear: null,
  };
  const gold = makeAdminPrinting({
    shortCode: "RAD-T05",
    publicCode: "RAD-T05-EN",
    language: "EN",
    finish: "normal",
    rarity: "common",
    artist: "Riot Artist",
  });

  it("fills the gaps of a paired side from a printing it already has", () => {
    const candidate = makeCandidatePrinting({
      shortCode: "RAD-T05",
      publicCode: "RAD-T05",
      language: "EN",
      rarity: null,
      artist: null,
      finish: null,
      pairedSide,
    });
    const filled = withExistingSideFields(candidate, [gold]);
    expect(missingPrintingFields(buildPrintingFieldsFromCandidate(filled))).toEqual([]);
    expect(filled).toMatchObject({
      publicCode: gold.publicCode,
      rarity: "common",
      artist: "Riot Artist",
      finish: "normal",
    });
  });

  it("keeps the values the contributor sent", () => {
    const candidate = makeCandidatePrinting({
      shortCode: "RAD-T05",
      publicCode: "RAD-T05",
      language: "EN",
      rarity: null,
      artist: "Other Artist",
      finish: "normal",
      pairedSide,
    });
    expect(withExistingSideFields(candidate, [gold]).artist).toBe("Other Artist");
  });

  it("leaves a single-sided candidate and an unknown side alone", () => {
    const single = makeCandidatePrinting({
      shortCode: "RAD-T05",
      publicCode: "RAD-T05",
      artist: null,
      pairedSide: null,
    });
    const unknown = makeCandidatePrinting({
      shortCode: "RAD-T09",
      publicCode: "RAD-T09",
      artist: null,
      pairedSide,
    });
    expect(withExistingSideFields(single, [gold])).toBe(single);
    expect(withExistingSideFields(unknown, [gold])).toBe(unknown);
  });

  it("skips a printing of the side in another language", () => {
    const candidate = makeCandidatePrinting({
      shortCode: "RAD-T05",
      publicCode: "RAD-T05",
      language: "DE",
      artist: null,
      pairedSide,
    });
    expect(withExistingSideFields(candidate, [gold])).toBe(candidate);
  });
});

describe("summarizeCandidatePrinting", () => {
  it("joins the details it has", () => {
    const candidate = makeCandidatePrinting({
      rarity: "epic",
      finish: "foil",
      artVariant: "alternate",
    });
    expect(summarizeCandidatePrinting(candidate)).toBe("epic · foil · alternate");
  });

  it("says so when it has none", () => {
    const candidate = makeCandidatePrinting({ rarity: null, finish: null, artVariant: null });
    expect(summarizeCandidatePrinting(candidate)).toBe("No details");
  });
});

describe("candidateRowSummary", () => {
  it("joins finish, rarity and artist", () => {
    const candidate = makeCandidatePrinting({
      finish: "foil",
      rarity: "epic",
      artist: "Riot Artist",
    });
    expect(candidateRowSummary(candidate)).toBe("foil · epic · Riot Artist");
  });

  it("says so when it has none", () => {
    const candidate = makeCandidatePrinting({ finish: null, rarity: null, artist: null });
    expect(candidateRowSummary(candidate)).toBe("No details");
  });
});

describe("printingAsAccepted", () => {
  it("states the set as the slug an accept takes", () => {
    const printing = makeAdminPrinting({ setId: "019cfc3b-0369", setSlug: "OGN", artist: "Kudos" });
    expect(printingAsAccepted(printing)).toMatchObject({ setId: "OGN", artist: "Kudos" });
  });
});

describe("pairedSideFromCandidate", () => {
  it("keeps the side's printed fields and leaves size and channels to the printing", () => {
    const candidate = makeCandidatePrinting({
      shortCode: "RAD-T05",
      publicCode: "RAD-T05",
      rarity: "common",
      artist: "",
      language: "FR",
      size: "oversized",
      distributionChannelSlugs: ["worlds-2025"],
    });

    const side = pairedSideFromCandidate(
      { cardId: "gold", candidate, candidatePrintingIds: ["cp-1", "cp-2"] },
      { artist: "Kudos" },
    );

    expect(side).toEqual({
      cardId: "gold",
      candidatePrintingIds: ["cp-1", "cp-2"],
      printingFields: expect.objectContaining({
        shortCode: "RAD-T05",
        artist: "Kudos",
        language: "FR",
      }),
    });
    expect(side.printingFields).not.toHaveProperty("size");
    expect(side.printingFields).not.toHaveProperty("distributionChannelSlugs");
  });
});
