import { beforeEach, describe, expect, it, vi } from "vitest";

import { cardNameKeys } from "../../../lib/card-names.js";
import {
  encodeFingerprint,
  MARK_STORED_HEIGHT,
  MARK_STORED_WIDTH,
} from "../../../lib/image-fingerprint.js";
import { buildCardDetail, buildUnmatchedDetail } from "./candidate-card-detail.js";
import { buildCandidateCardList } from "./candidate-card-list.js";

function createMockRepo(overrides: Record<string, unknown> = {}) {
  const repo = {
    listCardsForSourceList: vi.fn().mockResolvedValue([]),
    listCandidateCardsForSourceList: vi.fn().mockResolvedValue([]),
    listPrintingsForSourceList: vi.fn().mockResolvedValue([]),
    listCandidatePrintingsForSourceList: vi.fn().mockResolvedValue([]),
    listAliasesForSourceList: vi.fn().mockResolvedValue([]),
    listPendingSubmissionCandidateIds: vi.fn().mockResolvedValue([]),
    exportCards: vi.fn().mockResolvedValue([]),
    exportPrintings: vi.fn().mockResolvedValue([]),
    exportCardErrata: vi.fn().mockResolvedValue([]),
    cardForDetailBySlug: vi.fn().mockResolvedValue(undefined),
    cardErrataForDetail: vi.fn().mockResolvedValue([]),
    candidateCardsForDetail: vi.fn().mockResolvedValue([]),
    candidatePrintingsForDetail: vi.fn().mockResolvedValue([]),
    printingsForDetail: vi.fn().mockResolvedValue([]),
    facesOfPrintings: vi.fn().mockResolvedValue([]),
    setInfoByIds: vi.fn().mockResolvedValue([]),
    setPrintedTotalBySlugs: vi.fn().mockResolvedValue([]),
    markerSlugsByIds: vi.fn().mockResolvedValue([]),
    distributionChannelSlugsForPrintings: vi.fn().mockResolvedValue([]),
    printingImagesForDetail: vi.fn().mockResolvedValue([]),
    ...overrides,
  } as any;
  repo.cardNameKeys ??= vi.fn(async () => {
    const card = await repo.cardForDetailBySlug();
    return cardNameKeys(card?.normName ?? "", []);
  });
  return repo;
}

function createMockMarketplaceRepo(overrides: Record<string, unknown> = {}) {
  return {
    variantsForCard: vi.fn().mockResolvedValue([]),
    ...overrides,
  } as any;
}

const mpRepo = () => createMockMarketplaceRepo();
describe("buildCardDetail", () => {
  const matchedCard = {
    id: "card-1",
    slug: "x",
    name: "X",
    normName: "x",
    type: null,
    superTypes: [] as string[],
    domains: [] as string[],
    might: null,
    energy: null,
    power: null,
    mightBonus: null,
    keywords: [] as string[],
    tags: [] as string[],
    comment: null,
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("loads a card that has no alias rows by its own name", async () => {
    const candidateCardsForDetail = vi.fn().mockResolvedValue([]);
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "fireball",
        name: "Fireball",
        normName: "fireball",
        types: ["spell"],
        superTypes: [],
        domains: ["fury"],
        might: 3,
        energy: 2,
        power: null,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      candidateCardsForDetail,
    });

    const result = await buildCardDetail(repo, mpRepo(), "fireball");

    expect(result.card?.slug).toBe("fireball");
    expect(candidateCardsForDetail).toHaveBeenCalledWith(["fireball"]);
  });

  it("returns card detail with all fields for matched card", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "fireball",
        name: "Fireball",
        normName: "fireball",
        types: ["spell"],
        superTypes: [],
        domains: ["fury"],
        might: 3,
        energy: 2,
        power: null,
        mightBonus: null,
        keywords: ["burn"],
        tags: [],
        comment: "a comment",
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["fireball"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
      printingsForDetail: vi.fn().mockResolvedValue([]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "fireball");

    expect(result.card).not.toBeNull();
    expect(result.card?.slug).toBe("fireball");
    expect(result.displayName).toBe("Fireball");
  });

  it("matches candidates only by the name keys the card owns", async () => {
    const candidateCardsForDetail = vi.fn().mockResolvedValue([]);
    const cardNameKeysMock = vi.fn().mockResolvedValue(["annietibbers"]);
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-b",
        slug: "annie-tibbers",
        name: "Annie, Tibbers",
        normName: "annietibbers",
        types: ["unit"],
        superTypes: [],
        domains: [],
        might: null,
        energy: null,
        power: null,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: cardNameKeysMock,
      candidateCardsForDetail,
      printingsForDetail: vi.fn().mockResolvedValue([]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });

    await buildCardDetail(repo, mpRepo(), "annie-tibbers");

    expect(cardNameKeysMock).toHaveBeenCalledWith("card-b");
    expect(candidateCardsForDetail.mock.calls[0]![0]).toEqual(["annietibbers"]);
  });

  it("returns null card for unmatched identifier", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(undefined),
    });

    const result = await buildCardDetail(repo, mpRepo(), "unknowncard");

    expect(result.card).toBeNull();
    expect(result.sources).toHaveLength(0);
    expect(result.displayName).toBe("unknowncard");
  });

  it("uses shortest candidate name for unmatched displayName", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "somecard",
        name: "Some Card",
        normName: "somecard",
        type: null,
        superTypes: [],
        domains: [],
        might: null,
        energy: null,
        power: null,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["somecard"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "a",
          name: "Long Name Here",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "e1",
          extraData: null,
          checkedAt: null,
        },
        {
          id: "cc-2",
          provider: "b",
          name: "Short",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "e2",
          extraData: null,
          checkedAt: null,
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "somecard");
    expect(result.displayName).toBe("Some Card");
  });

  it("uses identifier as displayName when no candidates", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(undefined),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "unknownid");
    expect(result.displayName).toBe("unknownid");
  });

  it("formats printings with set slug and expectedPrintingId", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "fireball",
        name: "Fireball",
        normName: "fireball",
        types: ["spell"],
        superTypes: [],
        domains: ["fury"],
        might: 3,
        energy: 2,
        power: null,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["fireball"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
      printingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "p-1",
          slug: "OGN-001:normal:",
          cardId: "card-1",
          setId: "set-uuid-1",
          shortCode: "OGN-001",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
          canonicalRank: 1,
        },
      ]),
      setInfoByIds: vi.fn().mockResolvedValue([
        {
          id: "set-uuid-1",
          slug: "origin",
          name: "Origin Set",
          releasedAt: "2026-01-01",
          printedTotal: 100,
        },
      ]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "fireball");

    expect(result.printings).toHaveLength(1);
    expect(result.printings[0]!.setId).toBe("origin");
    expect(result.printings[0]!.setName).toBe("Origin Set");
    expect(result.printings[0]!.expectedPrintingId).toBe("OGN-001::normal");
    expect(result.printings[0]!.pairedFace).toBeNull();
  });

  it("names the other face of a double-faced printing", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({ ...matchedCard, slug: "tentacle" }),
      cardNameKeys: vi.fn().mockResolvedValue(["tentacle"]),
      printingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "p-1",
          side: 2,
          faceId: "f-tentacle",
          cardId: "card-1",
          setId: "set-uuid-1",
          shortCode: "VEN-T06",
          markerSlugs: [],
          finish: "normal",
          language: "EN",
          size: "standard",
          canonicalRank: 1,
        },
      ]),
      facesOfPrintings: vi.fn().mockResolvedValue([
        {
          printingId: "p-1",
          side: 1,
          faceId: "f-empowered",
          cardName: "Empowered",
          cardSlug: "empowered",
          publicCode: "VEN-T01",
          imageUrl: "/media/empowered-full.webp",
        },
        {
          printingId: "p-1",
          side: 2,
          faceId: "f-tentacle",
          cardName: "Tentacle",
          cardSlug: "tentacle",
          publicCode: "VEN-T06",
          imageUrl: null,
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "tentacle");

    expect(repo.facesOfPrintings).toHaveBeenCalledWith(["p-1"]);
    expect(result.printings[0]!.pairedFace).toEqual({
      faceId: "f-empowered",
      cardName: "Empowered",
      cardSlug: "empowered",
      publicCode: "VEN-T01",
      imageUrl: "/media/empowered-full.webp",
    });
  });

  it("resolves promo type slugs for expectedPrintingId", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "fireball",
        name: "Fireball",
        normName: "fireball",
        types: ["spell"],
        superTypes: [],
        domains: ["fury"],
        might: 3,
        energy: 2,
        power: null,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["fireball"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
      printingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "p-1",
          slug: "OGN-001:foil:promo",
          cardId: "card-1",
          setId: "set-1",
          shortCode: "OGN-001",
          rarity: "rare",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: ["promo"],
          finish: "foil",
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
          canonicalRank: 1,
        },
      ]),
      setInfoByIds: vi
        .fn()
        .mockResolvedValue([
          { id: "set-1", slug: "origin", name: "Origin", releasedAt: null, printedTotal: null },
        ]),
      markerSlugsByIds: vi.fn().mockResolvedValue([]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "fireball");
    expect(result.printings[0]!.expectedPrintingId).toBe("OGN-001:promo:foil");
  });

  it("groups unlinked candidate printings into candidatePrintingGroups", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: null,
          shortCode: "OGN-001",
          setId: "s1",
          setName: "S",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p1",
          extraData: null,
          checkedAt: null,
        },
        {
          id: "cp-2",
          candidateCardId: "cc-1",
          printingId: null,
          shortCode: "OGN-001",
          setId: "s1",
          setName: "S",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "B",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p2",
          extraData: null,
          checkedAt: null,
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");

    expect(result.candidatePrintingGroups).toHaveLength(1);
    expect(result.candidatePrintingGroups[0]!.shortCodes).toEqual(["cp-1", "cp-2"]);
    expect(result.candidatePrintingGroups[0]!.expectedPrintingId).toBe("OGN-001::normal");
    expect(result.candidatePrintingGroups[0]!.suggestedPrintingId).toBeNull();
  });

  it("suggests the closest accepted printing for near-miss groups", async () => {
    const candidateCard = {
      id: "cc-1",
      provider: "riftcore",
      name: "X",
      type: null,
      superTypes: [],
      domains: [],
      might: null,
      energy: null,
      power: null,
      mightBonus: null,
      rulesText: null,
      effectText: null,
      tags: [],
      shortCode: null,
      externalId: "ext",
      extraData: null,
      checkedAt: null,
    };
    const makeCandidatePrinting = (overrides: Record<string, unknown>) => ({
      id: "cp-1",
      candidateCardId: "cc-1",
      printingId: null,
      shortCode: "OGN-066",
      setId: "s1",
      setName: "S",
      rarity: "rare",
      artVariant: "normal",
      isSigned: false,
      markerSlugs: [],
      finish: "foil",
      artist: "A",
      publicCode: "066",
      printedRulesText: null,
      printedEffectText: null,
      imageUrl: null,
      flavorText: null,
      externalId: "ext-p1",
      extraData: null,
      checkedAt: null,
      ...overrides,
    });
    const makeAcceptedPrinting = (overrides: Record<string, unknown>) => ({
      id: "p-plain",
      cardId: "card-1",
      setId: "set-uuid-1",
      shortCode: "OGN-066",
      rarity: "rare",
      artVariant: "normal",
      isSigned: false,
      markerSlugs: [],
      finish: "foil",
      language: "EN",
      artist: "A",
      publicCode: "066",
      printedRulesText: null,
      printedEffectText: null,
      flavorText: null,
      comment: null,
      canonicalRank: 1,
      ...overrides,
    });
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([candidateCard]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        makeCandidatePrinting({ id: "cp-1", externalId: "ext-p1", markerSlugs: ["promo"] }),
        makeCandidatePrinting({
          id: "cp-2",
          externalId: "ext-p2",
          shortCode: "ogn-066",
          finish: "normal",
          rarity: null,
        }),
        makeCandidatePrinting({ id: "cp-3", externalId: "ext-p3", shortCode: "OGN-999" }),
      ]),
      printingsForDetail: vi.fn().mockResolvedValue([
        makeAcceptedPrinting({ id: "p-plain", canonicalRank: 1 }),
        makeAcceptedPrinting({
          id: "p-le",
          markerSlugs: ["launch-exclusive"],
          canonicalRank: 2,
        }),
      ]),
      setInfoByIds: vi
        .fn()
        .mockResolvedValue([{ id: "set-uuid-1", slug: "ogn", name: "Origins", printedTotal: 298 }]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");

    const bySuggestion = new Map(
      result.candidatePrintingGroups.map((g) => [g.shortCodes[0], g.suggestedPrintingId]),
    );
    expect(bySuggestion.get("cp-1")).toBe("p-plain");
    expect(bySuggestion.get("cp-2")).toBe("p-plain");
    expect(bySuggestion.get("cp-3")).toBeNull();
  });

  it("prefers a marker superset over an unmarked printing for near-miss groups", async () => {
    const candidateCard = {
      id: "cc-1",
      provider: "riftcore",
      name: "X",
      type: null,
      superTypes: [],
      domains: [],
      might: null,
      energy: null,
      power: null,
      mightBonus: null,
      rulesText: null,
      effectText: null,
      tags: [],
      shortCode: null,
      externalId: "ext",
      extraData: null,
      checkedAt: null,
    };
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([candidateCard]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: null,
          shortCode: "UNL-169",
          setId: "s1",
          setName: "S",
          rarity: "rare",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: ["promo"],
          finish: "foil",
          artist: "A",
          publicCode: "169",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p1",
          extraData: null,
          checkedAt: null,
        },
      ]),
      printingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "p-plain",
          cardId: "card-1",
          setId: "set-uuid-1",
          shortCode: "UNL-169",
          rarity: "rare",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "foil",
          language: "EN",
          artist: "A",
          publicCode: "169",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
          canonicalRank: 1,
        },
        {
          id: "p-prerelease-promo",
          cardId: "card-1",
          setId: "set-uuid-1",
          shortCode: "UNL-169",
          rarity: "rare",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: ["prerelease", "promo"],
          finish: "foil",
          language: "EN",
          artist: "A",
          publicCode: "169",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
          canonicalRank: 2,
        },
      ]),
      setInfoByIds: vi
        .fn()
        .mockResolvedValue([
          { id: "set-uuid-1", slug: "unl", name: "Unlocked", printedTotal: 298 },
        ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");

    expect(result.candidatePrintingGroups[0]!.suggestedPrintingId).toBe("p-prerelease-promo");
  });

  it("prefers a marker match over a finish match for near-miss groups", async () => {
    const candidateCard = {
      id: "cc-1",
      provider: "riftbound-gg",
      name: "X",
      type: null,
      superTypes: [],
      domains: [],
      might: null,
      energy: null,
      power: null,
      mightBonus: null,
      rulesText: null,
      effectText: null,
      tags: [],
      shortCode: null,
      externalId: "ext",
      extraData: null,
      checkedAt: null,
    };
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([candidateCard]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: null,
          shortCode: "VEN-118",
          setId: "s1",
          setName: "S",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: ["promo"],
          finish: "normal",
          artist: "A",
          publicCode: "118",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p1",
          extraData: null,
          checkedAt: null,
        },
      ]),
      printingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "p-plain",
          cardId: "card-1",
          setId: "set-uuid-1",
          shortCode: "VEN-118",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          language: "EN",
          artist: "A",
          publicCode: "118",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
          canonicalRank: 1,
        },
        {
          id: "p-promo",
          cardId: "card-1",
          setId: "set-uuid-1",
          shortCode: "VEN-118",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: ["promo"],
          finish: "foil",
          language: "EN",
          artist: "A",
          publicCode: "118",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
          canonicalRank: 2,
        },
      ]),
      setInfoByIds: vi
        .fn()
        .mockResolvedValue([
          { id: "set-uuid-1", slug: "ven", name: "Vengeance", printedTotal: 298 },
        ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");

    expect(result.candidatePrintingGroups[0]!.suggestedPrintingId).toBe("p-promo");
  });

  it("excludes linked candidate printings from grouping", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: "linked-printing",
          shortCode: "OGN-001",
          setId: "s1",
          setName: "S",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p1",
          extraData: null,
          checkedAt: null,
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.candidatePrintingGroups).toHaveLength(0);
  });

  it("matches a linked candidate's art against the side showing this card", async () => {
    const fingerprint = (seed: number) =>
      encodeFingerprint({
        landscape: false,
        hash: Uint8Array.from([seed, seed, seed, seed, 0, 0, 0, 0]),
        mark: new Uint8Array(MARK_STORED_WIDTH * MARK_STORED_HEIGHT).fill(seed),
      });
    const image = (face: "front" | "back", seed: number) => ({
      id: `img-${face}`,
      printingId: "pair",
      imageFileId: `file-${face}`,
      face,
      originalUrl: null,
      rehostedUrl: null,
      rotation: 0,
      needsTrim: false,
      needsLevels: false,
      quad: null,
      isActive: true,
      activateWhenRehosted: false,
      addedAt: new Date("2026-01-01T00:00:00.000Z"),
      uploadedByName: null,
      rehostAttempts: null,
      rehostError: null,
      rehostAttemptedAt: null,
      fingerprint: fingerprint(seed),
    });
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi
        .fn()
        .mockResolvedValue([{ id: "cc-1", provider: "gallery", checkedAt: null }]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: "pair",
          markerSlugs: [],
          imageFingerprint: fingerprint(200),
          checkedAt: null,
        },
      ]),
      printingsForDetail: vi
        .fn()
        .mockResolvedValue([
          { id: "pair", side: 2, setId: "s1", markerSlugs: [], canonicalRank: 1 },
        ]),
      printingImagesForDetail: vi.fn().mockResolvedValue([image("front", 7), image("back", 200)]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");

    expect(result.candidatePrintings[0]?.imageMatch).toBe("same");
  });

  it("reports a pending image's failed rehost and drops the fingerprint", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      printingsForDetail: vi
        .fn()
        .mockResolvedValue([{ id: "p1", side: 1, setId: "s1", markerSlugs: [], canonicalRank: 1 }]),
      printingImagesForDetail: vi.fn().mockResolvedValue([
        {
          id: "img-1",
          printingId: "p1",
          imageFileId: "file-1",
          face: "front",
          originalUrl: "https://example.com/card.png",
          rehostedUrl: null,
          rotation: 0,
          needsTrim: false,
          needsLevels: false,
          quad: null,
          isActive: false,
          activateWhenRehosted: true,
          addedAt: new Date("2026-01-01T00:00:00.000Z"),
          uploadedByName: null,
          rehostAttempts: 2,
          rehostError: "HTTP 404",
          rehostAttemptedAt: new Date("2026-11-12T10:00:00.000Z"),
          fingerprint: "fp",
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");

    expect(result.printingImages).toEqual([
      expect.objectContaining({
        id: "img-1",
        activateWhenRehosted: true,
        addedAt: "2026-01-01T00:00:00.000Z",
        uploadedByName: null,
        rehostFailure: {
          attempts: 2,
          error: "HTTP 404",
          lastAttemptAt: "2026-11-12T10:00:00.000Z",
        },
      }),
    ]);
    expect(result.printingImages[0]).not.toHaveProperty("fingerprint");
  });

  it("resolves finish from rarity when finish is null", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: null,
          shortCode: "OGN-001",
          setId: "s1",
          setName: "S",
          rarity: "rare",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: null,
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p1",
          extraData: null,
          checkedAt: null,
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.candidatePrintingGroups[0]!.expectedPrintingId).toBe("OGN-001::foil");
  });

  it("groups a candidate without a finish with one stating the finish its rarity implies", async () => {
    const printing = {
      candidateCardId: "cc-1",
      printingId: null,
      shortCode: "OGN-001",
      setId: "s1",
      setName: "S",
      rarity: "rare",
      artVariant: "normal",
      isSigned: false,
      markerSlugs: [],
      artist: "A",
      publicCode: "001",
      printedRulesText: null,
      printedEffectText: null,
      imageUrl: null,
      flavorText: null,
      extraData: null,
      checkedAt: null,
    };
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        { ...printing, id: "cp-1", finish: null, externalId: "ext-p1" },
        { ...printing, id: "cp-2", finish: "foil", externalId: "ext-p2" },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.candidatePrintingGroups.map((group) => group.shortCodes)).toEqual([
      ["cp-1", "cp-2"],
    ]);
  });

  it("resolves finish to normal for Common/Uncommon rarity", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: null,
          shortCode: "OGN-001",
          setId: "s1",
          setName: "S",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: null,
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p1",
          extraData: null,
          checkedAt: null,
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.candidatePrintingGroups[0]!.expectedPrintingId).toBe("OGN-001::normal");
  });

  it("resolves finish to empty string when both finish and rarity are null", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: null,
          shortCode: "OGN-001",
          setId: "s1",
          setName: "S",
          rarity: null,
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: null,
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p1",
          extraData: null,
          checkedAt: null,
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.candidatePrintingGroups[0]!.expectedPrintingId).toBe("OGN-001::");
  });

  it("formats candidate card checkedAt as ISO string", async () => {
    const testDate = new Date("2026-01-15T10:30:00Z");
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: testDate,
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.sources[0]!.checkedAt).toBe(testDate.toISOString());
  });

  it("returns null checkedAt when candidate card checkedAt is null", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.sources[0]!.checkedAt).toBeNull();
  });

  it("fetches set printed totals for unlinked candidate printings", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: null,
          shortCode: "OGN-001",
          setId: "candidate-set-slug",
          setName: "S",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p1",
          extraData: null,
          checkedAt: null,
        },
      ]),
      setPrintedTotalBySlugs: vi
        .fn()
        .mockResolvedValue([{ slug: "candidate-set-slug", printedTotal: 200 }]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.setTotals["candidate-set-slug"]).toBe(200);
    expect(repo.setPrintedTotalBySlugs).toHaveBeenCalledWith(["candidate-set-slug"]);
  });

  it("derives expectedCardId from earliest normal printing", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "fireball",
        name: "Fireball",
        normName: "fireball",
        types: ["spell"],
        superTypes: [],
        domains: ["fury"],
        might: 3,
        energy: 2,
        power: null,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["fireball"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
      printingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "p-1",
          slug: "SFD-113:normal:",
          cardId: "card-1",
          setId: "set-2",
          shortCode: "SFD-113",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "113",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
        },
        {
          id: "p-2",
          slug: "OGN-001:normal:",
          cardId: "card-1",
          setId: "set-1",
          shortCode: "OGN-001",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
        },
      ]),
      setInfoByIds: vi.fn().mockResolvedValue([
        {
          id: "set-1",
          slug: "origin",
          name: "Origin",
          releasedAt: "2025-01-01",
          printedTotal: null,
        },
        {
          id: "set-2",
          slug: "second",
          name: "Second",
          releasedAt: "2026-01-01",
          printedTotal: null,
        },
      ]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "fireball");
    expect(result.expectedCardId).toBe("fireball");
  });

  it("falls back to all printings when no normal variants exist", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "fireball",
        name: "Fireball",
        normName: "fireball",
        types: ["spell"],
        superTypes: [],
        domains: ["fury"],
        might: 3,
        energy: 2,
        power: null,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["fireball"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
      printingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "p-1",
          slug: "OGN-001a:foil:",
          cardId: "card-1",
          setId: "set-1",
          shortCode: "OGN-001a",
          rarity: "rare",
          artVariant: "alternate",
          isSigned: false,
          markerSlugs: [],
          finish: "foil",
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
        },
      ]),
      setInfoByIds: vi.fn().mockResolvedValue([
        {
          id: "set-1",
          slug: "origin",
          name: "Origin",
          releasedAt: "2025-01-01",
          printedTotal: null,
        },
      ]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "fireball");
    expect(result.expectedCardId).toBe("fireball");
  });

  it("derives expectedCardId from candidate printing groups when no printings", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: null,
          shortCode: "OGN-002a",
          setId: "s1",
          setName: "S",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "002",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p1",
          extraData: null,
          checkedAt: null,
        },
      ]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.expectedCardId).toBe("x");
  });

  it("returns current slug as expectedCardId when no printings or groups", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "existing-slug",
        name: "X",
        normName: "x",
        types: ["unit"],
        superTypes: [],
        domains: ["fury"],
        might: 1,
        energy: 1,
        power: 1,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
      printingsForDetail: vi.fn().mockResolvedValue([]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "existing-slug");
    expect(result.expectedCardId).toBe("x");
  });

  it("returns empty string expectedCardId when no printings, groups, or slug", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(undefined),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "nothing");
    expect(result.expectedCardId).toBe("nothing");
  });

  it("sorts printings by canonicalRank", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "x",
        name: "X",
        normName: "x",
        types: ["unit"],
        superTypes: [],
        domains: ["fury"],
        might: 1,
        energy: 1,
        power: 1,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
      printingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "p-2",
          slug: "OGN-002:normal:",
          cardId: "card-1",
          setId: "set-1",
          shortCode: "OGN-002",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "002",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
          canonicalRank: 2,
        },
        {
          id: "p-1",
          slug: "OGN-001:normal:",
          cardId: "card-1",
          setId: "set-1",
          shortCode: "OGN-001",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
          canonicalRank: 1,
        },
      ]),
      setInfoByIds: vi
        .fn()
        .mockResolvedValue([
          { id: "set-1", slug: "origin", name: "Origin", releasedAt: null, printedTotal: null },
        ]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.printings.map((p) => p.id)).toEqual(["p-1", "p-2"]);
  });

  it("includes set totals for accepted printings", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "x",
        name: "X",
        normName: "x",
        types: ["unit"],
        superTypes: [],
        domains: ["fury"],
        might: 1,
        energy: 1,
        power: 1,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
      printingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "p-1",
          slug: "OGN-001:normal:",
          cardId: "card-1",
          setId: "set-1",
          shortCode: "OGN-001",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "001",
          printedRulesText: null,
          printedEffectText: null,
          flavorText: null,
          comment: null,
        },
      ]),
      setInfoByIds: vi
        .fn()
        .mockResolvedValue([
          { id: "set-1", slug: "origin", name: "Origin", releasedAt: null, printedTotal: 150 },
        ]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.setTotals).toEqual({ origin: 150 });
  });

  it("does not duplicate set totals already fetched from accepted printings", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "x",
        name: "X",
        normName: "x",
        types: ["unit"],
        superTypes: [],
        domains: ["fury"],
        might: 1,
        energy: 1,
        power: 1,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "X",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
      candidatePrintingsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cp-1",
          candidateCardId: "cc-1",
          printingId: null,
          shortCode: "OGN-002",
          setId: "origin",
          setName: "Origin",
          rarity: "common",
          artVariant: "normal",
          isSigned: false,
          markerSlugs: [],
          finish: "normal",
          artist: "A",
          publicCode: "002",
          printedRulesText: null,
          printedEffectText: null,
          imageUrl: null,
          flavorText: null,
          externalId: "ext-p1",
          extraData: null,
          checkedAt: null,
        },
      ]),
      printingsForDetail: vi.fn().mockResolvedValue([]),
      setInfoByIds: vi.fn().mockResolvedValue([]),
      setPrintedTotalBySlugs: vi.fn().mockResolvedValue([{ slug: "origin", printedTotal: 150 }]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "x");
    expect(result.setTotals).toEqual({ origin: 150 });
  });

  it("skips set totals query when no unlinked candidate printing sets differ", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(undefined),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCardDetail(repo, mpRepo(), "nothing");
    expect(repo.setPrintedTotalBySlugs).not.toHaveBeenCalled();
    expect(result.setTotals).toEqual({});
  });
  it("passes through marketplace mappings for a matched card", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue({
        id: "card-1",
        slug: "x",
        name: "X",
        normName: "x",
        types: ["unit"],
        superTypes: [],
        domains: ["fury"],
        might: 1,
        energy: 1,
        power: 1,
        mightBonus: null,
        keywords: [],
        tags: [],
        comment: null,
      }),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
      printingsForDetail: vi.fn().mockResolvedValue([]),
      printingImagesForDetail: vi.fn().mockResolvedValue([]),
    });
    const marketplaceRepo = createMockMarketplaceRepo({
      variantsForCard: vi.fn().mockResolvedValue([
        {
          targetPrintingId: "p-en",
          marketplace: "cardmarket",
          externalId: 123,
          productName: "X",
          finish: "normal",
          variantLanguage: null,
          ownerPrintingId: "p-en",
          ownerLanguage: "EN",
        },
        {
          targetPrintingId: "p-zh",
          marketplace: "cardmarket",
          externalId: 123,
          productName: "X",
          finish: "normal",
          variantLanguage: null,
          ownerPrintingId: "p-en",
          ownerLanguage: "EN",
        },
        {
          targetPrintingId: "p-en",
          marketplace: "ebay",
          externalId: 999,
          productName: "X",
          finish: "normal",
          variantLanguage: "EN",
          ownerPrintingId: "p-en",
          ownerLanguage: "EN",
        },
      ]),
    });

    const result = await buildCardDetail(repo, marketplaceRepo, "x");

    expect(marketplaceRepo.variantsForCard).toHaveBeenCalledWith("card-1");
    expect(result.marketplaceMappings).toHaveLength(2);
    expect(result.marketplaceMappings[0]).toMatchObject({
      targetPrintingId: "p-en",
      marketplace: "cardmarket",
      externalId: 123,
      ownerPrintingId: "p-en",
    });
    expect(result.marketplaceMappings[1]).toMatchObject({
      targetPrintingId: "p-zh",
      marketplace: "cardmarket",
      ownerPrintingId: "p-en",
    });
  });

  it("leaves marketplace mappings empty when the card is unmatched", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(undefined),
      candidateCardsForDetail: vi.fn().mockResolvedValue([]),
    });
    const marketplaceRepo = createMockMarketplaceRepo();

    const result = await buildCardDetail(repo, marketplaceRepo, "missing");

    expect(marketplaceRepo.variantsForCard).not.toHaveBeenCalled();
    expect(result.marketplaceMappings).toEqual([]);
  });
});

describe("buildUnmatchedDetail", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns reshaped detail for unmatched candidates", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(undefined),
      candidateCardsForDetail: vi.fn().mockResolvedValue([
        {
          id: "cc-1",
          provider: "gallery",
          name: "New Card",
          type: null,
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          rulesText: null,
          effectText: null,
          tags: [],
          shortCode: null,
          externalId: "ext",
          extraData: null,
          checkedAt: null,
        },
      ]),
    });

    const result = await buildUnmatchedDetail(repo, "newcard");

    expect(result.displayName).toBe("New Card");
    expect(result.sources).toHaveLength(1);
    expect(result).toHaveProperty("defaultCardId");
    expect(result).toHaveProperty("setTotals");
    expect(result).toHaveProperty("candidatePrintings");
    expect(result).toHaveProperty("candidatePrintingGroups");
    expect(result).not.toHaveProperty("card");
    expect(result).not.toHaveProperty("printings");
    expect(result).not.toHaveProperty("printingImages");
  });
});

describe("provider scoping (allowedProviders)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  function candidate(id: string, provider: string, name = "X") {
    return {
      id,
      provider,
      name,
      type: null,
      superTypes: [],
      domains: [],
      might: null,
      energy: null,
      power: null,
      mightBonus: null,
      rulesText: null,
      effectText: null,
      tags: [],
      shortCode: null,
      externalId: `ext-${id}`,
      extraData: null,
      checkedAt: null,
    };
  }

  it("buildCandidateCardList filters candidates to allowed providers", async () => {
    const repo = createMockRepo({
      listCardsForSourceList: vi.fn().mockResolvedValue([]),
      listCandidateCardsForSourceList: vi.fn().mockResolvedValue([
        { id: "cc-1", normName: "alpha", name: "Alpha", provider: "gallery", checkedAt: null },
        { id: "cc-2", normName: "alpha", name: "Alpha", provider: "ocr", checkedAt: null },
      ]),
    });

    const result = await buildCandidateCardList(repo, new Set(), new Set(["gallery"]));

    expect(result).toHaveLength(1);
    expect(result[0]!.candidateCount).toBe(1);
  });

  it("buildCandidateCardList drops matched cards with no allowed candidates", async () => {
    const repo = createMockRepo({
      listCardsForSourceList: vi.fn().mockResolvedValue([
        { id: "card-1", slug: "alpha", name: "Alpha", normName: "alpha" },
        { id: "card-2", slug: "beta", name: "Beta", normName: "beta" },
      ]),
      listCandidateCardsForSourceList: vi.fn().mockResolvedValue([
        { id: "cc-1", normName: "alpha", name: "Alpha", provider: "gallery", checkedAt: null },
        { id: "cc-2", normName: "beta", name: "Beta", provider: "ocr", checkedAt: null },
      ]),
    });

    const result = await buildCandidateCardList(repo, new Set(), new Set(["gallery"]));

    expect(result.map((r) => r.cardSlug)).toEqual(["alpha"]);
  });

  it("buildCandidateCardList drops unmatched groups with only disallowed candidates", async () => {
    const repo = createMockRepo({
      listCandidateCardsForSourceList: vi
        .fn()
        .mockResolvedValue([
          { id: "cc-1", normName: "newcard", name: "New Card", provider: "ocr", checkedAt: null },
        ]),
    });

    const result = await buildCandidateCardList(repo, new Set(), new Set(["gallery"]));
    expect(result).toEqual([]);
  });

  it("buildCandidateCardList is unscoped when allowedProviders is null", async () => {
    const repo = createMockRepo({
      listCardsForSourceList: vi
        .fn()
        .mockResolvedValue([{ id: "card-1", slug: "alpha", name: "Alpha", normName: "alpha" }]),
      listCandidateCardsForSourceList: vi.fn().mockResolvedValue([]),
    });

    const result = await buildCandidateCardList(repo, new Set(), null);
    expect(result).toHaveLength(1);
    expect(result[0]!.candidateCount).toBe(0);
  });

  it("buildCardDetail filters sources and their candidate printings", async () => {
    const matchedCard = {
      id: "card-1",
      slug: "x",
      name: "X",
      normName: "x",
      type: null,
      superTypes: [],
      domains: [],
      might: null,
      energy: null,
      power: null,
      mightBonus: null,
      keywords: [],
      tags: [],
      comment: null,
    };
    const candidatePrintingsForDetail = vi.fn().mockResolvedValue([]);
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi
        .fn()
        .mockResolvedValue([candidate("cc-1", "gallery"), candidate("cc-2", "ocr")]),
      candidatePrintingsForDetail,
    });

    const result = await buildCardDetail(repo, mpRepo(), "x", new Set(["gallery"]));

    expect(result.sources.map((s) => s.provider)).toEqual(["gallery"]);
    expect(candidatePrintingsForDetail).toHaveBeenCalledWith(["cc-1"]);
  });

  it("buildCardDetail skips marketplace mappings for scoped callers", async () => {
    const matchedCard = {
      id: "card-1",
      slug: "x",
      name: "X",
      normName: "x",
      type: null,
      superTypes: [],
      domains: [],
      might: null,
      energy: null,
      power: null,
      mightBonus: null,
      keywords: [],
      tags: [],
      comment: null,
    };
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(matchedCard),
      cardNameKeys: vi.fn().mockResolvedValue(["x"]),
      candidateCardsForDetail: vi.fn().mockResolvedValue([candidate("cc-1", "gallery")]),
    });
    const marketplaceRepo = createMockMarketplaceRepo();

    const result = await buildCardDetail(repo, marketplaceRepo, "x", new Set(["gallery"]));

    expect(marketplaceRepo.variantsForCard).not.toHaveBeenCalled();
    expect(result.marketplaceMappings).toEqual([]);
  });

  it("buildUnmatchedDetail filters sources to allowed providers", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(undefined),
      candidateCardsForDetail: vi
        .fn()
        .mockResolvedValue([
          candidate("cc-1", "gallery", "New Card"),
          candidate("cc-2", "ocr", "New Card"),
        ]),
    });

    const result = await buildUnmatchedDetail(repo, "newcard", new Set(["gallery"]));
    expect(result.sources.map((s) => s.provider)).toEqual(["gallery"]);
  });

  it("an empty allowlist scopes to nothing (fail closed)", async () => {
    const repo = createMockRepo({
      cardForDetailBySlug: vi.fn().mockResolvedValue(undefined),
      candidateCardsForDetail: vi.fn().mockResolvedValue([candidate("cc-1", "gallery")]),
    });

    const result = await buildUnmatchedDetail(repo, "newcard", new Set());
    expect(result.sources).toEqual([]);
  });
});
