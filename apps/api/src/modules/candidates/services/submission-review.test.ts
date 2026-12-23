import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Repos, Transact } from "../../../deps.js";
import { AppError } from "../../../errors.js";
import type { Io } from "../../../io.js";
import { candidatePrintingRow } from "../../../test/candidate-printing-row.js";
import { insertNewPrinting } from "../../catalog/services/printing-admin.js";
import { acceptSubmission, moveSubmission, rejectSubmission } from "./submission-review.js";

vi.mock(import("../../catalog/services/printing-admin.js"), async (importOriginal) => ({
  ...(await importOriginal()),
  insertNewPrinting: vi.fn(),
}));

const ADMIN_ID = "a0000000-0001-4000-a000-000000000001";
const NOW = new Date("2026-09-10T12:00:00Z");

const pendingSubmission = {
  id: "sub-1",
  status: "pending",
  kind: "correction",
  candidateCardId: "cc-1",
};

const candidate = {
  id: "cc-1",
  provider: "usersubmission",
  externalId: "jinx--20260901--u1",
  name: "Jinx",
  normName: "jinx",
};

function createRepos(overrides: Record<string, unknown> = {}) {
  const repos = {
    cardSubmissions: {
      getByCandidateCardId: vi.fn().mockResolvedValue(pendingSubmission),
      lockByCandidateCardId: vi.fn().mockResolvedValue(pendingSubmission),
      liveCardByNormName: vi.fn().mockResolvedValue({ id: "card-1", slug: "jinx" }),
      getByExternalId: vi.fn().mockResolvedValue(pendingSubmission),
      resolve: vi.fn(),
      setResolutionMessage: vi.fn(),
      setCard: vi.fn(),
      candidatePrintingImageUrls: vi.fn().mockResolvedValue([]),
      pendingByCandidateCardIds: vi.fn().mockResolvedValue([pendingSubmission]),
      credit: vi.fn(),
      resolvePending: vi.fn().mockResolvedValue(true),
    },
    workspaceQueue: {
      uncheckedCardDifferences: vi.fn().mockResolvedValue([]),
      uncheckedLinkedPrintings: vi.fn().mockResolvedValue([]),
      newCandidatePrintings: vi.fn().mockResolvedValue([]),
    },
    candidateCards: {
      candidateCardById: vi.fn().mockResolvedValue(candidate),
      checkCandidateCard: vi.fn(),
      checkCandidatePrintingsForCard: vi.fn(),
      moveCandidateCardToCard: vi.fn(),
      removePrintingLinkOverridesForCandidateCard: vi.fn(),
    },
    catalogMutations: {
      getFullCardById: vi.fn().mockResolvedValue({ id: "card-1", name: "Jinx", slug: "jinx" }),
      getCardBySlug: vi.fn().mockResolvedValue({ id: "card-9", name: "Ekko" }),
      updateCardById: vi.fn(),
      updatePrintingFieldById: vi.fn(),
      getFullPrintingById: vi
        .fn()
        .mockResolvedValue({ id: "p-1", setId: "set-uuid-ogn", artist: "Kudos Productions" }),
      sideOfFace: vi.fn().mockResolvedValue(2),
      acceptNewCardFromSources: vi.fn(),
      syncSelfAliasOnRename: vi.fn(),
    },
    keywords: {
      listCostKeywords: vi.fn().mockResolvedValue([]),
      recomputeForPrintingCard: vi.fn(),
    },
    cardTokens: { recomputeForPrintingCard: vi.fn() },
    catalog: { refreshCatalogViews: vi.fn(), refreshCardAggregates: vi.fn() },
    ignoredCandidates: { ignoreCards: vi.fn() },
    printingImages: {
      originalUrlsInUse: vi.fn().mockResolvedValue(new Set()),
      getCandidatePrintingById: vi
        .fn()
        .mockResolvedValue({ imageUrl: "https://example.test/gold.png", shortCode: "OGN-T05" }),
      faceForShortCode: vi.fn().mockResolvedValue("back"),
      insertImage: vi.fn().mockResolvedValue("image-1"),
      getForRehost: vi.fn().mockResolvedValue(undefined),
    },
    ingest: {
      allUnlinkedCandidatePrintings: vi.fn().mockResolvedValue([]),
      allCardNorms: vi.fn().mockResolvedValue([]),
      allCardNameAliases: vi.fn().mockResolvedValue([]),
      allPrintingKeys: vi.fn().mockResolvedValue([]),
      allPrintingLinkOverrides: vi.fn().mockResolvedValue([]),
      pairedRows: vi.fn().mockResolvedValue([]),
      pairedCards: vi.fn().mockResolvedValue([]),
    },
    adminEvents: { insert: vi.fn() },
    enums: {
      all: vi.fn().mockResolvedValue({
        languages: [{ slug: "EN" }],
        rarities: [{ slug: "common" }],
        artVariants: [{ slug: "normal" }],
        finishes: [{ slug: "normal" }],
        cardSizes: [{ slug: "standard" }],
        markers: [],
      }),
    },
    distributionChannels: { listBySlugs: vi.fn().mockResolvedValue([]) },
    sets: { getBySlug: vi.fn().mockResolvedValue({ id: "set-uuid-ogn" }) },
    ...overrides,
  };
  return repos as unknown as Repos;
}

const io = {} as Io;

function transactOn(repos: Repos): Transact {
  return (fn) => fn(repos);
}

const baseArgs = {
  candidateCardId: "cc-1",
  adminUserId: ADMIN_ID,
  scope: null,
  now: NOW,
};

const noPicks = { cardFields: [], printingFields: [], newPrintings: [], images: [] };

describe("acceptSubmission", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("applies a card-field pick and resolves the ledger as accepted", async () => {
    const repos = createRepos();

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [{ field: "energy", value: 3 }],
    });

    expect(result).toEqual({
      status: "accepted",
      applied: 1,
      createdPrintingIds: [],
      skipped: [],
    });
    expect(repos.catalogMutations.updateCardById).toHaveBeenCalledWith("card-1", { energy: 3 });
    expect(repos.candidateCards.checkCandidateCard).toHaveBeenCalledWith("cc-1");
    expect(repos.candidateCards.checkCandidatePrintingsForCard).toHaveBeenCalledWith("cc-1", []);
    expect(repos.cardSubmissions.resolve).toHaveBeenCalledWith("sub-1", {
      status: "accepted",
      resolvedAt: NOW,
      resolvedByUserId: ADMIN_ID,
      acceptedCardId: "card-1",
    });
    expect(repos.catalog.refreshCatalogViews).toHaveBeenCalledTimes(1);
  });

  it("skips a new printing carrying a value no admin list holds, and applies the rest", async () => {
    const repos = createRepos();

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [{ field: "energy", value: 3 }],
      newPrintings: [
        {
          candidatePrintingId: "cp-1",
          printingFields: {
            shortCode: "UNL-131",
            artist: "A",
            rarity: "common",
            publicCode: "UNL-131",
            language: "JP",
            markerSlugs: [],
            distributionChannelSlugs: [],
          },
        },
      ],
    });

    expect(result.status).toBe("accepted");
    expect(result.applied).toBe(1);
    expect(result.createdPrintingIds).toEqual([]);
    expect(result.skipped).toEqual([
      { candidatePrintingId: "cp-1", reason: 'not on an admin list: language "JP"' },
    ]);
  });

  it("leaves a skipped printing unchecked so it stays in the queue", async () => {
    const repos = createRepos();

    await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [{ field: "energy", value: 3 }],
      newPrintings: [
        {
          candidatePrintingId: "cp-1",
          printingFields: {
            shortCode: "UNL-131",
            artist: "A",
            rarity: "common",
            publicCode: "UNL-131",
            language: "JP",
            markerSlugs: [],
            distributionChannelSlugs: [],
          },
        },
      ],
    });

    expect(repos.candidateCards.checkCandidatePrintingsForCard).toHaveBeenCalledWith("cc-1", [
      "cp-1",
    ]);
  });

  it("refuses when a skip is the only thing there was to do", async () => {
    const repos = createRepos();

    await expect(
      acceptSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        ...noPicks,
        newPrintings: [
          {
            candidatePrintingId: "cp-1",
            printingFields: {
              shortCode: "UNL-131",
              artist: "A",
              rarity: "common",
              publicCode: "UNL-131",
              language: "JP",
              markerSlugs: [],
              distributionChannelSlugs: [],
            },
          },
        ],
      }),
    ).rejects.toThrow(AppError);
    expect(repos.cardSubmissions.resolve).not.toHaveBeenCalled();
  });

  it("skips a new printing that already exists on the card instead of overwriting it", async () => {
    const repos = createRepos();
    Object.assign(repos.catalogMutations, {
      getPrintingCardIdByComposite: vi.fn().mockResolvedValue({ cardId: "card-1" }),
      findPrintingIdByIdentity: vi.fn().mockResolvedValue({ id: "p-live" }),
      getCardById: vi.fn(),
    });
    const existing = {
      candidatePrintingId: "cp-1",
      printingFields: {
        shortCode: "OGN-027",
        artist: "Overwriting Artist",
        rarity: "common",
        publicCode: "OGN-027",
        markerSlugs: [],
        distributionChannelSlugs: [],
      },
    };

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [{ field: "energy", value: 3 }],
      newPrintings: [existing],
    });

    expect(result.createdPrintingIds).toEqual([]);
    expect(result.skipped).toEqual([
      {
        candidatePrintingId: "cp-1",
        reason: expect.stringContaining(
          'This card already has a printing with short code "OGN-027"',
        ),
      },
    ]);
    expect(repos.catalogMutations.getCardById).not.toHaveBeenCalled();
    expect(repos.candidateCards.checkCandidatePrintingsForCard).toHaveBeenCalledWith("cc-1", [
      "cp-1",
    ]);
  });

  it("checks a pick with a named other side against the two-sided printing", async () => {
    const repos = createRepos();
    vi.mocked(repos.ingest.pairedRows).mockResolvedValue([
      {
        ...candidatePrintingRow("cp-buff", { faceId: "face-buff", pairId: "pair-1" }),
        pairedWith: "cp-1",
        cardName: "Buff",
        normName: "buff",
      },
    ]);
    Object.assign(repos.catalogMutations, {
      getPrintingCardIdByComposite: vi.fn().mockResolvedValue({ cardId: "card-1" }),
      findPrintingIdByIdentity: vi.fn().mockResolvedValue({ id: "p-buff-gold" }),
    });

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [{ field: "energy", value: 3 }],
      newPrintings: [
        {
          candidatePrintingId: "cp-1",
          printingFields: {
            shortCode: "RAD-T05",
            artist: "Some Artist",
            rarity: "common",
            publicCode: "RAD-T05-EN",
            markerSlugs: [],
            distributionChannelSlugs: [],
          },
        },
      ],
    });

    expect(repos.catalogMutations.findPrintingIdByIdentity).toHaveBeenCalledWith(
      expect.objectContaining({ shortCode: "RAD-T05" }),
      "face-buff",
    );
    expect(result.skipped).toHaveLength(1);
  });

  it("creates a pick with a named other side as a two-sided printing", async () => {
    const repos = createRepos();
    vi.mocked(repos.ingest.pairedRows).mockResolvedValue([
      {
        ...candidatePrintingRow("cp-buff", { faceId: "face-buff", pairId: "pair-1" }),
        pairedWith: "cp-1",
        cardName: "Buff",
        normName: "buff",
      },
    ]);
    vi.mocked(insertNewPrinting).mockResolvedValue({ printingId: "p-buff-gold", imageIds: [] });
    Object.assign(repos, { printingEvents: { recordNew: vi.fn() } });
    Object.assign(repos.catalogMutations, {
      getPrintingCardIdByComposite: vi.fn().mockResolvedValue(undefined),
      findPrintingIdByIdentity: vi.fn().mockResolvedValue(undefined),
      findFaceIdByIdentity: vi.fn().mockResolvedValue(undefined),
    });
    const printingFields = {
      shortCode: "RAD-T05",
      artist: "Some Artist",
      rarity: "common",
      publicCode: "RAD-T05-EN",
      markerSlugs: [],
      distributionChannelSlugs: [],
    };

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      newPrintings: [{ candidatePrintingId: "cp-1", printingFields }],
    });

    expect(insertNewPrinting).toHaveBeenCalledWith(expect.anything(), "card-1", [
      { printingFields, candidatePrintingIds: ["cp-1"] },
      { faceId: "face-buff" },
    ]);
    expect(result.createdPrintingIds).toEqual(["p-buff-gold"]);
  });

  describe("a paired side the contributor sent", () => {
    const printingFields = {
      shortCode: "RAD-T05",
      setId: "rad",
      artist: "Some Artist",
      rarity: "common",
      finish: "normal",
      publicCode: "RAD-T05-EN",
      markerSlugs: [],
      distributionChannelSlugs: [],
    };
    const described = {
      ...candidatePrintingRow("cp-2", {
        shortCode: "RAD-T07",
        publicCode: "RAD-T07-EN",
        setId: null,
        rarity: null,
        finish: null,
        artist: "Other Artist",
        pairId: "pair-1",
      }),
      pairedWith: "cp-1",
      cardName: "Glory",
      normName: "glory",
    };

    function reposWithPairedSide(row: typeof described) {
      const repos = createRepos();
      vi.mocked(repos.ingest.pairedRows).mockResolvedValue([row]);
      vi.mocked(insertNewPrinting).mockResolvedValue({ printingId: "p-new", imageIds: [] });
      Object.assign(repos, { printingEvents: { recordNew: vi.fn() } });
      Object.assign(repos.catalogMutations, {
        getPrintingCardIdByComposite: vi.fn().mockResolvedValue(undefined),
        findPrintingIdByIdentity: vi.fn().mockResolvedValue(undefined),
        findFaceIdByIdentity: vi.fn().mockResolvedValue(undefined),
      });
      return repos;
    }

    it("creates a described side on its card, filling set, rarity and finish from the first side", async () => {
      const repos = reposWithPairedSide(described);
      vi.mocked(repos.cardSubmissions.liveCardByNormName).mockImplementation(async (normName) =>
        normName === "glory" ? { id: "card-glory", slug: "glory" } : { id: "card-1", slug: "jinx" },
      );

      await acceptSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        ...noPicks,
        newPrintings: [{ candidatePrintingId: "cp-1", printingFields }],
      });

      expect(insertNewPrinting).toHaveBeenCalledWith(expect.anything(), "card-1", [
        { printingFields, candidatePrintingIds: ["cp-1"] },
        {
          cardId: "card-glory",
          printingFields: expect.objectContaining({
            shortCode: "RAD-T07",
            setId: "rad",
            rarity: "common",
            finish: "normal",
            artist: "Other Artist",
          }),
          candidatePrintingIds: ["cp-2"],
        },
      ]);
    });

    it("skips a described side whose card is not in the catalog yet", async () => {
      const repos = reposWithPairedSide(described);
      vi.mocked(repos.cardSubmissions.liveCardByNormName).mockImplementation(async (normName) =>
        normName === "glory" ? null : { id: "card-1", slug: "jinx" },
      );

      const result = await acceptSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        ...noPicks,
        cardFields: [{ field: "energy", value: 3 }],
        newPrintings: [{ candidatePrintingId: "cp-1", printingFields }],
      });

      expect(insertNewPrinting).not.toHaveBeenCalled();
      expect(result.skipped).toEqual([
        {
          candidatePrintingId: "cp-1",
          reason: 'the other side\'s card "Glory" is not in the catalog yet',
        },
      ]);
    });

    it("pairs a photographed existing side by its face, not as a described one", async () => {
      const repos = reposWithPairedSide({
        ...described,
        faceId: "face-buff",
        imageUrl: "https://example.com/buff.jpg",
      });

      await acceptSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        ...noPicks,
        newPrintings: [{ candidatePrintingId: "cp-1", printingFields }],
      });

      expect(insertNewPrinting).toHaveBeenCalledWith(expect.anything(), "card-1", [
        { printingFields, candidatePrintingIds: ["cp-1"] },
        { faceId: "face-buff" },
      ]);
    });
  });

  it("links a colliding pick to the existing printing in the same request", async () => {
    const linkCandidatePrintings = vi.fn();
    const repos = createRepos({
      ingest: {
        allUnlinkedCandidatePrintings: vi.fn().mockResolvedValue([
          {
            id: "cp-1",
            shortCode: "OGN-027",
            finish: null,
            rarity: "common",
            markerSlugs: [],
            language: "EN",
            externalId: "jinx--1",
            size: null,
            cardName: "Jinx",
            provider: "usersubmission",
          },
        ]),
        allCardNorms: vi.fn().mockResolvedValue([{ id: "card-1", normName: "jinx" }]),
        allCardNameAliases: vi.fn().mockResolvedValue([]),
        allPrintingKeys: vi.fn().mockResolvedValue([
          {
            id: "p-live",
            cardId: "card-1",
            shortCode: "OGN-027",
            finish: "normal",
            markerSlugs: [],
            language: "EN",
            size: "standard",
          },
        ]),
        allPrintingLinkOverrides: vi.fn().mockResolvedValue([]),
        pairedRows: vi.fn().mockResolvedValue([]),
        pairedCards: vi.fn().mockResolvedValue([]),
      },
    });
    Object.assign(repos.candidateCards, { linkCandidatePrintings });
    Object.assign(repos.catalogMutations, {
      getPrintingCardIdByComposite: vi.fn().mockResolvedValue({ cardId: "card-1" }),
      findPrintingIdByIdentity: vi.fn().mockResolvedValue({ id: "p-live" }),
    });
    const collidingPick = {
      candidatePrintingId: "cp-1",
      printingFields: {
        shortCode: "OGN-027",
        rarity: "common",
        artist: "A",
        publicCode: "OGN-027",
        markerSlugs: [],
        distributionChannelSlugs: [],
      },
    };

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [{ field: "energy", value: 3 }],
      newPrintings: [collidingPick],
    });

    expect(result.createdPrintingIds).toEqual([]);
    expect(linkCandidatePrintings).toHaveBeenCalledWith(["cp-1"], "p-live");
  });

  it("links a colliding pick even when nothing else could be applied", async () => {
    const repos = createRepos();
    Object.assign(repos.catalogMutations, {
      getPrintingCardIdByComposite: vi.fn().mockResolvedValue({ cardId: "card-1" }),
      findPrintingIdByIdentity: vi.fn().mockResolvedValue({ id: "p-live" }),
    });

    await expect(
      acceptSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        ...noPicks,
        newPrintings: [
          {
            candidatePrintingId: "cp-1",
            printingFields: {
              shortCode: "OGN-027",
              rarity: "common",
              artist: "A",
              publicCode: "OGN-027",
              markerSlugs: [],
              distributionChannelSlugs: [],
            },
          },
        ],
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(repos.ingest.allUnlinkedCandidatePrintings).toHaveBeenCalled();
  });

  it("409s when a concurrent printing wins the identity at commit", async () => {
    const repos = createRepos();
    const failingCommit: Transact = async (fn) => {
      await fn(repos);
      throw Object.assign(new Error("duplicate key"), {
        code: "23505",
        constraint_name: "uq_faces_identity",
      });
    };

    await expect(
      acceptSubmission(failingCommit, repos, io, {
        ...baseArgs,
        ...noPicks,
        cardFields: [{ field: "energy", value: 3 }],
      }),
    ).rejects.toMatchObject({ status: 409, code: "CONFLICT" });
  });

  it("skips a second pick of the same printing identity", async () => {
    const repos = createRepos();
    Object.assign(repos.catalogMutations, {
      getPrintingCardIdByComposite: vi.fn().mockResolvedValue(null),
      findPrintingIdByIdentity: vi.fn().mockResolvedValue({ id: "p-live" }),
    });
    const fields = {
      shortCode: "OGN-027",
      artist: "A",
      rarity: "common",
      publicCode: "OGN-027",
      markerSlugs: [],
      distributionChannelSlugs: [],
    };

    await expect(
      acceptSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        ...noPicks,
        newPrintings: [
          { candidatePrintingId: "cp-1", printingFields: { ...fields, finish: "normal" } },
          { candidatePrintingId: "cp-2", printingFields: { ...fields, shortCode: "ogn-027" } },
        ],
      }),
    ).rejects.toThrow("another picked printing has the same short code");
    expect(repos.catalogMutations.findPrintingIdByIdentity).toHaveBeenCalledTimes(1);
    expect(repos.cardSubmissions.resolve).not.toHaveBeenCalled();
  });

  it("skips a new size whose existing side has different printed values and applies the rest", async () => {
    const repos = createRepos({
      sets: { getPrintedTotal: vi.fn().mockResolvedValue(null) },
    } as never);
    Object.assign(repos.catalogMutations, {
      getPrintingCardIdByComposite: vi.fn().mockResolvedValue(null),
      findPrintingIdByIdentity: vi.fn().mockResolvedValue(null),
      findFaceIdByIdentity: vi.fn().mockResolvedValue({ id: "face-1" }),
      getSetIdBySlug: vi.fn().mockResolvedValue({ id: "set-uuid" }),
      getFacePrintedFields: vi.fn().mockResolvedValue({
        setId: "set-uuid",
        rarity: "common",
        artVariant: "normal",
        isSigned: false,
        isOvernumbered: false,
        artist: "Old Artist",
        publicCode: "OGN-027",
        printedRulesText: null,
        printedEffectText: null,
        flavorText: null,
        printedName: null,
        printedYear: null,
      }),
    });

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [{ field: "energy", value: 3 }],
      newPrintings: [
        {
          candidatePrintingId: "cp-1",
          printingFields: {
            shortCode: "OGN-027",
            setId: "ogn",
            artist: "New Artist",
            rarity: "common",
            publicCode: "OGN-027",
            size: "standard",
            markerSlugs: [],
            distributionChannelSlugs: [],
          },
        },
      ],
    });

    expect(result.skipped).toEqual([
      {
        candidatePrintingId: "cp-1",
        reason:
          "The existing OGN-027 normal EN face differs in artist. Edit that face or the source first.",
      },
    ]);
    expect(result.applied).toBe(1);
  });

  it("resolves as not_applied when every pick was unticked", async () => {
    const repos = createRepos();

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
    });

    expect(result).toEqual({
      status: "not_applied",
      applied: 0,
      createdPrintingIds: [],
      skipped: [],
    });
    expect(repos.cardSubmissions.resolve).toHaveBeenCalledWith("sub-1", {
      status: "not_applied",
      resolvedAt: NOW,
      resolvedByUserId: ADMIN_ID,
      acceptedCardId: null,
    });
    expect(repos.cardSubmissions.candidatePrintingImageUrls).toHaveBeenCalledWith("cc-1");
  });

  it("keeps the submission open after a single pick while another field is undecided", async () => {
    const repos = createRepos();
    vi.mocked(repos.workspaceQueue.newCandidatePrintings).mockResolvedValue([
      { id: "cp-9" } as never,
    ]);

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [{ field: "energy", value: 3 }],
      untilDecided: true,
    });

    expect(result).toMatchObject({ status: "pending", applied: 1 });
    expect(repos.cardSubmissions.credit).toHaveBeenCalledWith("sub-1", "card-1");
    expect(repos.cardSubmissions.resolve).not.toHaveBeenCalled();
    expect(repos.cardSubmissions.resolvePending).not.toHaveBeenCalled();
    expect(repos.candidateCards.checkCandidateCard).not.toHaveBeenCalled();
    expect(repos.candidateCards.checkCandidatePrintingsForCard).not.toHaveBeenCalled();
    expect(repos.cardSubmissions.candidatePrintingImageUrls).not.toHaveBeenCalled();
  });

  it("settles a single pick as accepted when it was the last undecided field", async () => {
    const repos = createRepos();
    vi.mocked(repos.cardSubmissions.pendingByCandidateCardIds).mockResolvedValue([
      { ...pendingSubmission, acceptedCardId: "card-1" } as never,
    ]);

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [{ field: "energy", value: 3 }],
      untilDecided: true,
    });

    expect(result).toMatchObject({ status: "accepted", applied: 1 });
    expect(repos.cardSubmissions.resolvePending).toHaveBeenCalledWith("sub-1", {
      status: "accepted",
      resolvedAt: NOW,
      resolvedByUserId: ADMIN_ID,
      acceptedCardId: "card-1",
    });
  });

  it("settles as accepted without a pick when the admin marks it applied", async () => {
    const repos = createRepos();

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      markApplied: true,
    });

    expect(result).toMatchObject({ status: "accepted", applied: 0, createdPrintingIds: [] });
    expect(repos.cardSubmissions.resolve).toHaveBeenCalledWith(
      "sub-1",
      expect.objectContaining({ status: "accepted", resolvedByUserId: ADMIN_ID }),
    );
  });

  it("skips writing picks that hold the stored values and still records them as applied", async () => {
    const repos = createRepos();

    const result = await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [{ field: "name", value: "Jinx" }],
      printingFields: [
        { printingId: "p-1", field: "setId", value: "OGN", source: "manual" },
        { printingId: "p-1", field: "artist", value: "Kudos Productions", source: "manual" },
      ],
    });

    expect(repos.catalogMutations.updateCardById).not.toHaveBeenCalled();
    expect(repos.catalogMutations.updatePrintingFieldById).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "accepted", applied: 3 });
  });

  it("reads each printing once for a run of picks on it", async () => {
    const repos = createRepos();

    await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      printingFields: [
        { printingId: "p-1", field: "artist", value: "Kudos Productions", source: "manual" },
        { printingId: "p-1", field: "flavorText", value: "Boom.", source: "manual" },
        { printingId: "p-1", field: "flavorText", value: "Boom.", source: "manual" },
      ],
    });

    expect(repos.catalogMutations.getFullPrintingById).toHaveBeenCalledTimes(1);
    expect(repos.catalogMutations.updatePrintingFieldById).toHaveBeenCalledTimes(1);
  });

  it("writes a set pick that names a different set", async () => {
    const repos = createRepos({
      sets: { getBySlug: vi.fn().mockResolvedValue({ id: "set-uuid-sfd" }) },
    });

    await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      printingFields: [{ printingId: "p-1", field: "setId", value: "SFD", source: "manual" }],
    });

    expect(repos.catalogMutations.updatePrintingFieldById).toHaveBeenCalledWith(
      "p-1",
      "setId",
      "set-uuid-sfd",
      1,
    );
  });

  it("applies typography to an untouched printing pick", async () => {
    const repos = createRepos();

    await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      printingFields: [
        {
          printingId: "p-1",
          field: "printedRulesText",
          value: "It's ready...",
          source: "provider",
        },
      ],
    });

    expect(repos.catalogMutations.updatePrintingFieldById).toHaveBeenCalledWith(
      "p-1",
      "printedRulesText",
      "It’s ready…",
      1,
    );
  });

  it("leaves an edited printing pick exactly as the reviewer typed it", async () => {
    const repos = createRepos();

    await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      printingFields: [
        {
          printingId: "p-1",
          field: "printedRulesText",
          value: "It's ready...",
          source: "manual",
        },
      ],
    });

    expect(repos.catalogMutations.updatePrintingFieldById).toHaveBeenCalledWith(
      "p-1",
      "printedRulesText",
      "It's ready...",
      1,
    );
    expect(repos.keywords.listCostKeywords).not.toHaveBeenCalled();
  });

  it("writes a printing pick to the side its face is on", async () => {
    const repos = createRepos();

    await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      printingFields: [
        {
          printingId: "p-1",
          faceId: "face-gold",
          field: "artist",
          value: "Gold Artist",
          source: "manual",
        },
      ],
    });

    expect(repos.catalogMutations.sideOfFace).toHaveBeenCalledWith("p-1", "face-gold");
    expect(repos.catalogMutations.updatePrintingFieldById).toHaveBeenCalledWith(
      "p-1",
      "artist",
      "Gold Artist",
      2,
    );
  });

  it("normalizes a printing pick against the side its face is on", async () => {
    const repos = createRepos();
    vi.mocked(repos.catalogMutations).getSetPrintedTotalForPrinting = vi
      .fn()
      .mockResolvedValue({ printedTotal: 10 }) as never;

    await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      printingFields: [
        {
          printingId: "p-1",
          faceId: "face-gold",
          field: "publicCode",
          value: "OGN-T05",
          source: "provider",
        },
      ],
    });

    expect(repos.catalogMutations.getSetPrintedTotalForPrinting).toHaveBeenCalledWith("p-1", 2);
  });

  it("attaches a candidate image to the side the reviewer picked", async () => {
    const repos = createRepos();

    await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      images: [{ candidatePrintingId: "cp-1", printingId: "p-1", faceId: "face-gold" }],
    });

    expect(repos.printingImages.insertImage).toHaveBeenCalledWith(
      "p-1",
      "https://example.test/gold.png",
      "main",
      "back",
    );
    expect(repos.printingImages.faceForShortCode).not.toHaveBeenCalled();
  });

  it("attaches a candidate image by its short code when no side was picked", async () => {
    const repos = createRepos();

    await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      images: [{ candidatePrintingId: "cp-1", printingId: "p-1" }],
    });

    expect(repos.printingImages.faceForShortCode).toHaveBeenCalledWith("p-1", "OGN-T05");
    expect(repos.printingImages.insertImage).toHaveBeenCalledWith(
      "p-1",
      "https://example.test/gold.png",
      "main",
      "back",
    );
  });

  it("reads the card once for a run of card picks", async () => {
    const repos = createRepos();

    await acceptSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      ...noPicks,
      cardFields: [
        { field: "energy", value: 3 },
        { field: "power", value: 2 },
      ],
    });

    expect(repos.catalogMutations.getFullCardById).toHaveBeenCalledTimes(1);
    expect(repos.catalogMutations.updateCardById).toHaveBeenCalledTimes(2);
  });

  it("skips the view refresh when nothing was applied", async () => {
    const repos = createRepos();

    await acceptSubmission(transactOn(repos), repos, io, { ...baseArgs, ...noPicks });

    expect(repos.catalog.refreshCatalogViews).not.toHaveBeenCalled();
  });

  it("rejects an invalid pick value with 400", async () => {
    const repos = createRepos();

    await expect(
      acceptSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        ...noPicks,
        cardFields: [{ field: "energy", value: "lots" }],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("conflicts on a submission that is already settled", async () => {
    const repos = createRepos({
      cardSubmissions: {
        getByCandidateCardId: vi
          .fn()
          .mockResolvedValue({ ...pendingSubmission, status: "accepted" }),
      },
    });

    await expect(
      acceptSubmission(transactOn(repos), repos, io, { ...baseArgs, ...noPicks }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("404s when no ledger row points at the candidate", async () => {
    const repos = createRepos({
      cardSubmissions: { getByCandidateCardId: vi.fn().mockResolvedValue(null) },
    });

    await expect(
      acceptSubmission(transactOn(repos), repos, io, { ...baseArgs, ...noPicks }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("404s when the correction has no live card to apply to", async () => {
    const repos = createRepos();
    (repos.cardSubmissions.liveCardByNormName as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    await expect(
      acceptSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        ...noPicks,
        cardFields: [{ field: "energy", value: 3 }],
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("forbids a grant holder whose scope excludes the candidate's provider", async () => {
    const repos = createRepos();

    await expect(
      acceptSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        ...noPicks,
        scope: new Set(["gallery"]),
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(repos.cardSubmissions.resolve).not.toHaveBeenCalled();
  });
});

describe("moveSubmission", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const ekko = { id: "card-9", name: "Ekko", normName: "ekko", slug: "ekko" };

  it("points the candidate and the ledger row at the picked card", async () => {
    const repos = createRepos();
    vi.mocked(repos.catalogMutations.getFullCardById).mockResolvedValue(ekko as never);

    const result = await moveSubmission(transactOn(repos), repos, {
      ...baseArgs,
      cardId: "card-9",
    });

    expect(result).toEqual({ cardSlug: "ekko" });
    expect(repos.candidateCards.moveCandidateCardToCard).toHaveBeenCalledWith("cc-1", {
      name: "Ekko",
      normName: "ekko",
    });
    expect(repos.cardSubmissions.setCard).toHaveBeenCalledWith(
      "sub-1",
      { name: "Ekko", slug: "ekko" },
      ADMIN_ID,
    );
    expect(repos.candidateCards.removePrintingLinkOverridesForCandidateCard).toHaveBeenCalledWith(
      "cc-1",
    );
    expect(repos.adminEvents.insert).toHaveBeenCalledWith(
      expect.objectContaining({ action: "card-submission.move", cardSlug: "ekko" }),
    );
  });

  it("moves a paired side named after the submitted card along with it", async () => {
    const repos = createRepos();
    vi.mocked(repos.catalogMutations.getFullCardById).mockResolvedValue(ekko as never);
    vi.mocked(repos.ingest.pairedCards).mockResolvedValue([
      {
        id: "cc-2",
        provider: "usersubmission",
        externalId: "x",
        normName: "jinx",
        pairedWith: "p",
      },
      {
        id: "cc-3",
        provider: "usersubmission",
        externalId: "y",
        normName: "gold",
        pairedWith: "p",
      },
    ]);

    await moveSubmission(transactOn(repos), repos, { ...baseArgs, cardId: "card-9" });

    const moved = vi.mocked(repos.candidateCards.moveCandidateCardToCard).mock.calls;
    expect(moved.map(([id]) => id)).toEqual(["cc-1", "cc-2"]);
  });

  it("refuses to move a submission onto the card it already belongs to", async () => {
    const repos = createRepos();
    vi.mocked(repos.catalogMutations.getFullCardById).mockResolvedValue({
      ...ekko,
      name: "Jinx",
      normName: "jinx",
    } as never);

    await expect(
      moveSubmission(transactOn(repos), repos, { ...baseArgs, cardId: "card-1" }),
    ).rejects.toMatchObject({ status: 400 });
    expect(repos.candidateCards.moveCandidateCardToCard).not.toHaveBeenCalled();
  });

  it("refuses a settled submission", async () => {
    const repos = createRepos();
    vi.mocked(repos.cardSubmissions.getByCandidateCardId).mockResolvedValue({
      ...pendingSubmission,
      status: "accepted",
    } as never);

    await expect(
      moveSubmission(transactOn(repos), repos, { ...baseArgs, cardId: "card-9" }),
    ).rejects.toBeInstanceOf(AppError);
    expect(repos.candidateCards.moveCandidateCardToCard).not.toHaveBeenCalled();
  });

  it("refuses a card that does not exist", async () => {
    const repos = createRepos();
    vi.mocked(repos.catalogMutations.getFullCardById).mockResolvedValue(undefined);

    await expect(
      moveSubmission(transactOn(repos), repos, { ...baseArgs, cardId: "missing" }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("rejectSubmission", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("writes the message, ignores the candidate and resolves as rejected", async () => {
    const repos = createRepos();

    await rejectSubmission(transactOn(repos), repos, io, {
      ...baseArgs,
      reason: "unverified",
      note: "No source for this printing",
    });

    expect(repos.cardSubmissions.setResolutionMessage).toHaveBeenCalledWith("sub-1", {
      reason: "unverified",
      note: "No source for this printing",
      resolvedByUserId: ADMIN_ID,
    });
    expect(repos.ignoredCandidates.ignoreCards).toHaveBeenCalledWith([
      { provider: "usersubmission", externalId: "jinx--20260901--u1" },
    ]);
    expect(repos.cardSubmissions.resolve).toHaveBeenCalledWith("sub-1", {
      status: "rejected",
      resolvedAt: NOW,
      resolvedByUserId: ADMIN_ID,
    });
    expect(repos.cardSubmissions.getByExternalId).not.toHaveBeenCalled();
  });

  it("conflicts on a submission that is already settled", async () => {
    const repos = createRepos({
      cardSubmissions: {
        getByCandidateCardId: vi
          .fn()
          .mockResolvedValue({ ...pendingSubmission, status: "rejected" }),
      },
    });

    await expect(
      rejectSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        reason: "duplicate",
        note: null,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("conflicts without writing when the contributor withdrew it before the lock", async () => {
    const repos = createRepos({
      cardSubmissions: {
        getByCandidateCardId: vi.fn().mockResolvedValue(pendingSubmission),
        lockByCandidateCardId: vi.fn().mockResolvedValue(undefined),
        setResolutionMessage: vi.fn(),
      },
    });

    await expect(
      rejectSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        reason: "duplicate",
        note: null,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(repos.cardSubmissions.setResolutionMessage).not.toHaveBeenCalled();
    expect(repos.ignoredCandidates.ignoreCards).not.toHaveBeenCalled();
  });

  it("forbids an out-of-scope provider", async () => {
    const repos = createRepos();

    await expect(
      rejectSubmission(transactOn(repos), repos, io, {
        ...baseArgs,
        scope: new Set(["gallery"]),
        reason: "duplicate",
        note: null,
      }),
    ).rejects.toBeInstanceOf(AppError);
    expect(repos.ignoredCandidates.ignoreCards).not.toHaveBeenCalled();
  });
});
