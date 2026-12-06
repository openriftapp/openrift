import { describe, expect, it } from "vitest";

import type { CandidateCardRow, CandidatePrintingRow } from "./candidate-presenters.js";
import { formatCandidateCard, formatCandidatePrinting } from "./candidate-presenters.js";

const CARD_ROW: CandidateCardRow = {
  id: "candidate-1",
  provider: "riot",
  name: "Yasuo, Windchaser",
  types: ["unit"],
  superTypes: ["champion"],
  domains: ["fury"],
  might: 4,
  energy: 3,
  power: 2,
  mightBonus: null,
  rulesText: "Deals 1 damage on play.",
  effectText: null,
  tags: ["ionia"],
  shortCode: "OGN-042",
  externalId: "ext-42",
  extraData: { rawRarity: "epic" },
  checkedAt: new Date("2026-08-15T23:59:07.250Z"),
  dismissedValues: {},
  submittedByUserId: "user-1",
  submissionNote: "Spotted in a prerelease pack.",
  submittedByName: "Poppy",
};

const PRINTING_ROW: CandidatePrintingRow = {
  id: "candidate-printing-1",
  candidateCardId: "candidate-1",
  printingId: null,
  shortCode: "OGN-042",
  setId: "ogn",
  setName: "Origins",
  rarity: "epic",
  artVariant: "alternate",
  isSigned: false,
  isOvernumbered: false,
  markerSlugs: ["foil-stamp"],
  distributionChannelSlugs: ["prerelease"],
  finish: "foil",
  size: "standard",
  artist: "Anon Artist",
  publicCode: "OGN-042-ALT",
  printedRulesText: "Deals 1 damage on play.",
  printedEffectText: null,
  imageUrl: "https://images.example.test/ogn-042-alt.png",
  imageFingerprint: "AQA=",
  flavorText: "The wind knows.",
  language: "en",
  printedName: "Yasuo, Windchaser",
  printedYear: 2026,
  releasedAt: null,
  releasePrecision: null,
  announcedAt: null,
  externalId: "ext-42-alt",
  extraData: null,
  checkedAt: new Date("2026-08-15T23:59:07.250Z"),
  dismissedValues: {},
  pairId: null,
};

describe("formatCandidateCard", () => {
  it("renders checkedAt as ISO 8601 and passes every other column through", () => {
    expect(formatCandidateCard(CARD_ROW)).toEqual({
      ...CARD_ROW,
      checkedAt: "2026-08-15T23:59:07.250Z",
    });
  });

  it("keeps an unchecked candidate's checkedAt null", () => {
    expect(formatCandidateCard({ ...CARD_ROW, checkedAt: null }).checkedAt).toBeNull();
  });
});

describe("formatCandidatePrinting", () => {
  it("renders checkedAt as ISO 8601, swaps the fingerprint for the match verdict and passes every other column through", () => {
    const { imageFingerprint: _fingerprint, pairId: _pairId, ...visible } = PRINTING_ROW;
    expect(formatCandidatePrinting(PRINTING_ROW, "mark")).toEqual({
      ...visible,
      imageMatch: "mark",
      checkedAt: "2026-08-15T23:59:07.250Z",
      pairedSide: null,
    });
  });

  it("presents the paired side, whether the catalog lists it or the contributor described it", () => {
    const listed = formatCandidatePrinting(
      {
        ...PRINTING_ROW,
        pairId: "pair-1",
        pairedId: "cp-buff",
        pairedFaceId: "face-buff",
        pairedCandidateName: "Buff",
        pairedCardId: "card-buff",
        pairedCardName: "Buff",
        pairedCardSlug: "buff",
        pairedPublicCode: "RAD-T03-EN",
        pairedImageUrl: null,
        pairedRulesText: null,
        pairedArtist: "Some Artist",
        pairedRarity: "common",
        pairedPrintedName: "Buff",
        pairedEffectText: null,
        pairedFlavorText: null,
        pairedArtVariant: "normal",
        pairedIsSigned: false,
        pairedIsOvernumbered: false,
        pairedMarkerSlugs: ["promo"],
        pairedPrintedYear: 2025,
      },
      null,
    );
    expect(listed.pairedSide).toEqual({
      candidatePrintingId: "cp-buff",
      faceId: "face-buff",
      cardId: "card-buff",
      cardName: "Buff",
      cardSlug: "buff",
      publicCode: "RAD-T03-EN",
      imageUrl: null,
      printedRulesText: null,
      artist: "Some Artist",
      rarity: "common",
      printedName: "Buff",
      printedEffectText: null,
      flavorText: null,
      artVariant: "normal",
      isSigned: false,
      isOvernumbered: false,
      markerSlugs: ["promo"],
      printedYear: 2025,
    });
    expect(listed).not.toHaveProperty("pairedId");
    expect(listed).not.toHaveProperty("pairId");

    const described = formatCandidatePrinting(
      {
        ...PRINTING_ROW,
        pairedId: "cp-glory",
        pairedFaceId: null,
        pairedCandidateName: "Glory",
        pairedCardId: null,
        pairedCardName: null,
        pairedCardSlug: null,
        pairedPublicCode: "RAD-T07-EN",
        pairedImageUrl: null,
        pairedRulesText: "Shine.",
        pairedArtist: null,
        pairedRarity: null,
      },
      null,
    );
    expect(described.pairedSide).toMatchObject({ faceId: null, cardId: null, cardName: "Glory" });
  });

  it("keeps an unchecked printing's checkedAt null", () => {
    expect(
      formatCandidatePrinting({ ...PRINTING_ROW, checkedAt: null }, null).checkedAt,
    ).toBeNull();
  });
});
