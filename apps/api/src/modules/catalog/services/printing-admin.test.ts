import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Transact } from "../../../deps.js";
import type { Io } from "../../../io.js";
import {
  cleanupOrphanedImageFiles,
  createNewPrinting,
  createNewPrintings,
  deletePrinting,
  insertNewPrinting,
  updatePrintingMarkers,
  withPrintingIdentityConflicts,
} from "./printing-admin.js";

vi.mock("./images/variants.js", () => ({
  deleteRehostFiles: vi.fn(async () => {}),
}));

import { deleteRehostFiles } from "./images/variants.js";

function mockTransact(trxRepos: unknown): Transact {
  return (fn) => fn(trxRepos as any) as any;
}

describe("updatePrintingMarkers", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("throws NOT_FOUND when printing does not exist", async () => {
    const trxRepos = {
      catalogMutations: {
        getPrintingById: vi.fn(async () => null),
      },
      markers: {},
    };

    await expect(
      updatePrintingMarkers(mockTransact(trxRepos), "p-missing", ["promo"]),
    ).rejects.toThrow("Printing not found");
  });

  it("throws BAD_REQUEST when any marker slug is unknown", async () => {
    const trxRepos = {
      catalogMutations: {
        getPrintingById: vi.fn(async () => ({
          id: "p-uuid",
          shortCode: "OGN-001",
          finish: "normal",
        })),
      },
      markers: {
        listBySlugs: vi.fn(async () => [{ id: "m-1", slug: "promo" }]),
        setForPrinting: vi.fn(async () => {}),
      },
    };

    await expect(
      updatePrintingMarkers(mockTransact(trxRepos), "p-uuid", ["promo", "unknown"]),
    ).rejects.toThrow("Unknown marker slug(s): unknown");
  });

  it("clears markers when the slug list is empty", async () => {
    const setForPrinting = vi.fn(async () => {});
    const trxRepos = {
      catalogMutations: {
        getPrintingById: vi.fn(async () => ({
          id: "p-uuid",
          shortCode: "OGN-001",
          finish: "normal",
        })),
      },
      markers: { setForPrinting },
    };

    await updatePrintingMarkers(mockTransact(trxRepos), "p-uuid", []);

    expect(setForPrinting).toHaveBeenCalledWith("p-uuid", [], 1);
  });

  it("syncs markers via the join table for a non-empty slug list", async () => {
    const setForPrinting = vi.fn(async () => {});
    const trxRepos = {
      catalogMutations: {
        getPrintingById: vi.fn(async () => ({
          id: "p-uuid",
          shortCode: "OGN-001",
          finish: "normal",
        })),
      },
      markers: {
        listBySlugs: vi.fn(async () => [{ id: "m-1", slug: "promo" }]),
        setForPrinting,
      },
    };

    await updatePrintingMarkers(mockTransact(trxRepos), "p-uuid", ["promo"]);

    expect(setForPrinting).toHaveBeenCalledWith("p-uuid", ["m-1"], 1);
  });
});

const NO_PRINTING_BLOCKERS = {
  copies: 0,
  collectionEvents: 0,
  listEntries: 0,
  loans: 0,
  cardTrades: 0,
  marketplaceProductVariants: 0,
  productPrintings: 0,
};

describe("deletePrinting", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("throws NOT_FOUND when printing does not exist", async () => {
    const repos = {
      catalogMutations: {
        getPrintingById: vi.fn(async () => null),
      },
    };
    const transact = mockTransact(repos);

    await expect(deletePrinting(transact, {} as Io, repos as any, "p-missing")).rejects.toThrow(
      "Printing not found",
    );
  });

  it("unlinks candidates, deletes images, link overrides, and printing", async () => {
    const unlinkCandidatePrintingsByPrintingId = vi.fn(async () => {});
    const deletePrintingImagesByPrintingId = vi.fn(async () => []);
    const deletePrintingLinkOverridesById = vi.fn(async () => {});
    const deletePrintingById = vi.fn(async () => {});
    const detachDecksBeforeCatalogDeletion = vi.fn(async () => {});

    const repos = {
      catalogMutations: {
        getPrintingById: vi.fn(async () => ({ id: "p-uuid" })),
        detachDecksBeforeCatalogDeletion,
        deletePrintingImagesByPrintingId,
        deletePrintingById,
      },
      candidateCards: {
        unlinkCandidatePrintingsByPrintingId,
        deletePrintingLinkOverridesById,
      },
      catalogDeleteGuards: {
        countForPrinting: vi.fn(async () => NO_PRINTING_BLOCKERS),
      },
    };
    const transact = mockTransact(repos);

    await deletePrinting(transact, {} as Io, repos as any, "p-uuid");

    expect(detachDecksBeforeCatalogDeletion).toHaveBeenCalledExactlyOnceWith(["p-uuid"], undefined);
    expect(detachDecksBeforeCatalogDeletion.mock.invocationCallOrder[0]).toBeLessThan(
      unlinkCandidatePrintingsByPrintingId.mock.invocationCallOrder[0]!,
    );
    expect(unlinkCandidatePrintingsByPrintingId).toHaveBeenCalledWith("p-uuid");
    expect(deletePrintingImagesByPrintingId).toHaveBeenCalledWith("p-uuid");
    expect(deletePrintingLinkOverridesById).toHaveBeenCalledWith("p-uuid");
    expect(deletePrintingById).toHaveBeenCalledWith("p-uuid");
  });

  it("blocks the delete with a typed 409 naming the referencing user data", async () => {
    const deletePrintingById = vi.fn(async () => {});
    const repos = {
      catalogMutations: {
        getPrintingById: vi.fn(async () => ({ id: "p-uuid" })),
        deletePrintingById,
      },
      catalogDeleteGuards: {
        countForPrinting: vi.fn(async () => ({
          ...NO_PRINTING_BLOCKERS,
          copies: 3,
          listEntries: 1,
        })),
      },
    };
    const transact = mockTransact(repos);

    await expect(deletePrinting(transact, {} as Io, repos as any, "p-uuid")).rejects.toMatchObject({
      name: "AppError",
      status: 409,
      message:
        "Printing cannot be deleted, it is still referenced by: collection copies (3), list entries (1)",
    });
    expect(deletePrintingById).not.toHaveBeenCalled();
  });

  it("cleans up rehosted files on disk after transaction", async () => {
    const repos = {
      catalogMutations: {
        getPrintingById: vi.fn(async () => ({ id: "p-uuid" })),
        detachDecksBeforeCatalogDeletion: vi.fn(async () => {}),
        deletePrintingImagesByPrintingId: vi.fn(async () => [
          { imageFileId: "ci-1" },
          { imageFileId: "ci-2" },
        ]),
        deletePrintingById: vi.fn(async () => {}),
        deleteImageFileIfUnreferenced: vi.fn(async (id: string) =>
          id === "ci-1"
            ? { id: "ci-1", rehostedUrl: "/media/cards/g1/img-1" }
            : { id: "ci-2", rehostedUrl: null },
        ),
      },
      candidateCards: {
        unlinkCandidatePrintingsByPrintingId: vi.fn(async () => {}),
        deletePrintingLinkOverridesById: vi.fn(async () => {}),
      },
      catalogDeleteGuards: {
        countForPrinting: vi.fn(async () => NO_PRINTING_BLOCKERS),
      },
    };
    const transact = mockTransact(repos);

    await deletePrinting(transact, {} as Io, repos as any, "p-uuid");

    expect(deleteRehostFiles).toHaveBeenCalledTimes(1);
    expect(deleteRehostFiles).toHaveBeenCalledWith({}, "/media/cards/g1/img-1");
  });

  it("releases the substitute-art pin of a face deleted with the printing", async () => {
    const deleteImageFileIfUnreferenced = vi.fn(async (id: string) => ({
      id,
      rehostedUrl: `/media/cards/ed/${id}`,
    }));
    const repos = {
      catalogMutations: {
        getPrintingById: vi.fn(async () => ({ id: "p-uuid" })),
        detachDecksBeforeCatalogDeletion: vi.fn(async () => {}),
        deletePrintingImagesByPrintingId: vi.fn(async () => []),
        deletePrintingById: vi.fn(async () => ({
          id: "p-uuid",
          releasedImageFileIds: ["pinned"],
        })),
        deleteImageFileIfUnreferenced,
      },
      candidateCards: {
        unlinkCandidatePrintingsByPrintingId: vi.fn(async () => {}),
        deletePrintingLinkOverridesById: vi.fn(async () => {}),
      },
      catalogDeleteGuards: {
        countForPrinting: vi.fn(async () => NO_PRINTING_BLOCKERS),
      },
    };

    await deletePrinting(mockTransact(repos), {} as Io, repos as any, "p-uuid");

    expect(deleteImageFileIfUnreferenced).toHaveBeenCalledWith("pinned");
    expect(deleteRehostFiles).toHaveBeenCalledWith({}, "/media/cards/ed/pinned");
  });
});

describe("cleanupOrphanedImageFiles", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  function recordingTransact(
    deleted: { id: string; rehostedUrl: string | null } | undefined,
    events: string[],
  ) {
    const deleteImageFileIfUnreferenced = vi.fn(async () => {
      events.push("delete row");
      return deleted;
    });
    const transact = (async (fn) => {
      const result = await fn({ catalogMutations: { deleteImageFileIfUnreferenced } } as any);
      events.push("commit");
      return result;
    }) as Transact;
    vi.mocked(deleteRehostFiles).mockImplementation(async () => {
      events.push("delete files");
    });
    return { transact, deleteImageFileIfUnreferenced };
  }

  it("removes the files of a deleted row only after its delete committed", async () => {
    const events: string[] = [];
    const { transact } = recordingTransact(
      { id: "if-1", rehostedUrl: "/media/cards/f1/if-1" },
      events,
    );

    await cleanupOrphanedImageFiles({} as Io, transact, ["if-1"]);

    expect(events).toEqual(["delete row", "commit", "delete files"]);
    expect(deleteRehostFiles).toHaveBeenCalledWith({}, "/media/cards/f1/if-1");
  });

  it("keeps the files of a row the locked check kept", async () => {
    const events: string[] = [];
    const { transact } = recordingTransact(undefined, events);

    await cleanupOrphanedImageFiles({} as Io, transact, ["if-1"]);

    expect(events).toEqual(["delete row", "commit"]);
    expect(deleteRehostFiles).not.toHaveBeenCalled();
  });

  it("removes no files for a deleted row that was never rehosted", async () => {
    const { transact } = recordingTransact({ id: "if-1", rehostedUrl: null }, []);

    await cleanupOrphanedImageFiles({} as Io, transact, ["if-1"]);

    expect(deleteRehostFiles).not.toHaveBeenCalled();
  });

  it("checks a file listed twice once", async () => {
    const { transact, deleteImageFileIfUnreferenced } = recordingTransact(undefined, []);

    await cleanupOrphanedImageFiles({} as Io, transact, ["if-1", "if-1"]);

    expect(deleteImageFileIfUnreferenced).toHaveBeenCalledTimes(1);
  });
});

describe("insertNewPrinting", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  function trxRepos(overrides: Record<string, Record<string, unknown>> = {}) {
    const base: Record<string, Record<string, unknown>> = {
      catalogMutations: {
        getCardById: vi.fn(async () => ({ id: "card-uuid", name: "Test", slug: "test" })),
        getPrintingCardIdByComposite: vi.fn(async () => null),
        findPrintingIdByIdentity: vi.fn(async () => null),
        insertPrinting: vi.fn(async () => "p-uuid"),
        findFaceIdByIdentity: vi.fn(async (): Promise<{ id: string } | undefined> => ({
          id: "face-1",
        })),
        findFaceById: vi.fn(async (): Promise<{ id: string; language: string } | undefined> => ({
          id: "face-x",
          language: "EN",
        })),
        getFacePrintedFields: vi.fn(
          async (): Promise<Record<string, unknown> | undefined> => undefined,
        ),
        getSetIdBySlug: vi.fn(async () => ({ id: "set-uuid" })),
        sideOfFace: vi.fn(async () => 1),
      },
      candidateCards: {
        linkAndCheckCandidatePrintings: vi.fn(async () => {}),
        linkIdentitiesForCandidatePrintings: vi.fn(
          async (): Promise<Record<string, unknown>[]> => [],
        ),
        upsertPrintingLinkOverrides: vi.fn(async () => {}),
      },
      printingImages: {
        insertImage: vi.fn(async () => "pi-1"),
      },
      ingest: {
        pairedRows: vi.fn(
          async (): Promise<
            { pairedWith: string; faceId: string | null; imageUrl: string | null }[]
          > => [],
        ),
      },
      enums: {
        all: vi.fn(async () => ({
          languages: ["EN", "DE"].map((slug) => ({ slug })),
          rarities: ["common", "uncommon", "rare", "epic", "showcase"].map((slug) => ({ slug })),
          artVariants: ["normal"].map((slug) => ({ slug })),
          finishes: ["normal", "foil"].map((slug) => ({ slug })),
          cardSizes: ["standard", "oversized"].map((slug) => ({ slug })),
          markers: ["promo"].map((slug) => ({ slug })),
        })),
      },
      distributionChannels: {
        listBySlugs: vi.fn(async (slugs: string[]) =>
          slugs.filter((slug) => slug === "worlds-2025").map((slug) => ({ id: "ch-1", slug })),
        ),
        setForPrinting: vi.fn(async () => {}),
      },
      sets: {
        upsert: vi.fn(async () => {}),
        getPrintedTotal: vi.fn(async () => null),
      },
      keywords: {
        listCostKeywords: vi.fn(async () => ["Equip", "Repeat"]),
        recomputeForPrintingCard: vi.fn(async () => {}),
      },
      cardTokens: {
        recomputeForPrintingCard: vi.fn(async () => {}),
      },
    };
    for (const [key, value] of Object.entries(overrides)) {
      base[key] = { ...base[key], ...value };
    }
    return base;
  }

  const FIELDS = {
    shortCode: "OGN-001",
    setId: "ogn",
    rarity: "common",
    artist: "A",
    publicCode: "001",
  };

  it.each([
    {
      name: "400s a printing without a set",
      override: { setId: undefined },
      named: "setId",
      candidatePrintingIds: ["cp-1"],
    },
    {
      name: "400s a printing without a rarity instead of making it common",
      override: { rarity: "" },
      named: "rarity, finish",
      candidatePrintingIds: [],
    },
    {
      name: "400s a printing without an artist or a public code",
      override: { artist: "", publicCode: "" },
      named: "artist, publicCode",
      candidatePrintingIds: [],
    },
    {
      name: "400s a printing whose public code is only whitespace",
      override: { publicCode: "  " },
      named: "publicCode",
      candidatePrintingIds: [],
    },
    {
      name: "400s a whitespace-only artist",
      override: { artist: "   " },
      named: "artist",
      candidatePrintingIds: [],
    },
  ])("$name", async ({ override, named, candidatePrintingIds }) => {
    const repos = trxRepos();
    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: { ...FIELDS, ...override }, candidatePrintingIds },
      ]),
    ).rejects.toMatchObject({ status: 400, message: expect.stringContaining(named) });
    expect(repos.catalogMutations!.insertPrinting).not.toHaveBeenCalled();
  });

  it("stores the short code and public code without outer whitespace", async () => {
    const repos = trxRepos();

    await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: { ...FIELDS, shortCode: " OGN-001 ", publicCode: " 001 " },
        candidatePrintingIds: [],
      },
    ]);

    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledWith(
      expect.objectContaining({ shortCode: "OGN-001", publicCode: "001" }),
      null,
    );
  });

  const STORED_FACE = {
    setId: "set-uuid",
    rarity: "common",
    artVariant: "normal",
    isSigned: false,
    isOvernumbered: false,
    artist: "A",
    publicCode: "001",
    printedRulesText: null,
    printedEffectText: null,
    flavorText: "Quiet.",
    printedName: null,
    printedYear: 2025,
  };

  function reusedFaceRepos(stored: Record<string, unknown> = {}) {
    return trxRepos({
      catalogMutations: {
        getFacePrintedFields: vi.fn(async () => ({ ...STORED_FACE, ...stored })),
      },
    });
  }

  it("409s a new size of an existing side whose printed values differ, naming the fields", async () => {
    const repos = reusedFaceRepos();

    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        {
          printingFields: { ...FIELDS, size: "oversized", artist: "B", flavorText: "Loud." },
          candidatePrintingIds: [],
        },
      ]),
    ).rejects.toMatchObject({
      status: 409,
      message:
        "The existing OGN-001 normal EN face differs in artist, flavor text. Edit that face or the source first.",
    });
    expect(repos.catalogMutations!.insertPrinting).not.toHaveBeenCalled();
  });

  it("reuses an existing side when every stated value matches it", async () => {
    const repos = reusedFaceRepos();

    await insertNewPrinting(repos as any, "card-uuid", [
      { printingFields: { ...FIELDS, size: "oversized" }, candidatePrintingIds: [] },
    ]);

    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledOnce();
  });

  it("does not count unstated text or default flags as a difference", async () => {
    const repos = reusedFaceRepos({ artVariant: "altart", isSigned: true });

    await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: { ...FIELDS, size: "oversized", flavorText: null, printedYear: null },
        candidatePrintingIds: [],
      },
    ]);

    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledOnce();
  });

  it("ignores surrounding whitespace in the stored side's values", async () => {
    const repos = reusedFaceRepos({ artist: " A ", flavorText: "Quiet.\n" });

    await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: { ...FIELDS, size: "oversized", flavorText: "Quiet." },
        candidatePrintingIds: [],
      },
    ]);

    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledOnce();
  });

  it("compares text after the same typography fixes it would write", async () => {
    const repos = reusedFaceRepos({ flavorText: "It’s quiet." });

    await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: { ...FIELDS, size: "oversized", flavorText: " It's quiet. " },
        candidatePrintingIds: [],
      },
    ]);

    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledOnce();
  });

  it("trims printed text and stores whitespace-only text as null", async () => {
    const repos = trxRepos();

    await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: {
          ...FIELDS,
          artist: " Riot Games ",
          printedRulesText: "  ",
          printedEffectText: "\n",
          flavorText: " A quiet line. ",
          printedName: " ",
        },
        candidatePrintingIds: [],
      },
    ]);

    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledWith(
      expect.objectContaining({
        artist: "Riot Games",
        printedRulesText: null,
        printedEffectText: null,
        flavorText: "A quiet line.",
        printedName: null,
      }),
      null,
    );
  });

  it("keeps a stated finish over the one the rarity implies", async () => {
    const repos = trxRepos();

    await insertNewPrinting(repos as any, "card-uuid", [
      { printingFields: { ...FIELDS, finish: "foil" }, candidatePrintingIds: [] },
    ]);

    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledWith(
      expect.objectContaining({ finish: "foil", rarity: "common" }),
      null,
    );
  });

  it.each([
    ["finish", { finish: "glossy" }, 'finish "glossy"'],
    ["size", { size: "jumbo" }, 'size "jumbo"'],
    ["language", { language: "XX" }, 'language "XX"'],
    ["art variant", { artVariant: "borderless" }, 'art variant "borderless"'],
    ["distribution channel", { distributionChannelSlugs: ["mail-in"] }, 'channel "mail-in"'],
    ["marker", { markerSlugs: ["bogus"] }, 'Printing not on an admin list: marker "bogus"'],
    ["rarity", { rarity: "SuperDuperRare" }, 'rarity "SuperDuperRare"'],
  ])("400s an unknown %s before touching the database", async (_field, override, named) => {
    const repos = trxRepos();

    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: { ...FIELDS, ...override }, candidatePrintingIds: [] },
      ]),
    ).rejects.toMatchObject({ status: 400, message: expect.stringContaining(named) });
    expect(repos.catalogMutations!.insertPrinting).not.toHaveBeenCalled();
  });

  it("checks the finish it inferred from the rarity", async () => {
    const repos = trxRepos({
      enums: {
        all: vi.fn(async () => ({
          languages: [{ slug: "EN" }],
          rarities: [{ slug: "epic" }],
          artVariants: [],
          finishes: [{ slug: "normal" }],
          cardSizes: [{ slug: "standard" }],
          markers: [],
        })),
      },
    });

    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: { ...FIELDS, rarity: "epic" }, candidatePrintingIds: [] },
      ]),
    ).rejects.toThrow('finish "foil"');
  });

  it("throws CONFLICT when printing identity belongs to a different card", async () => {
    const repos = trxRepos({
      catalogMutations: {
        getPrintingCardIdByComposite: vi.fn(async () => ({ cardId: "other-card-uuid" })),
      },
    });
    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: FIELDS, candidatePrintingIds: ["cp-1"] },
      ]),
    ).rejects.toThrow("already belongs to a different card");
  });

  it("throws CONFLICT when the card already has this printing identity, for every caller", async () => {
    const repos = trxRepos({
      catalogMutations: {
        getPrintingCardIdByComposite: vi.fn(async () => ({ cardId: "card-uuid" })),
        findPrintingIdByIdentity: vi.fn(async () => ({ id: "existing-uuid" })),
      },
    });

    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: FIELDS, candidatePrintingIds: ["cp-1"] },
      ]),
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining(
        'This card already has a printing with short code "OGN-001"',
      ),
    });
    expect(repos.catalogMutations!.insertPrinting).not.toHaveBeenCalled();
    expect(repos.candidateCards!.linkAndCheckCandidatePrintings).not.toHaveBeenCalled();
  });

  it("matches the identity on finish, size, language and markers", async () => {
    const repos = trxRepos({});

    await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: {
          ...FIELDS,
          finish: "foil",
          size: "oversized",
          language: "DE",
          markerSlugs: ["promo"],
        },
        candidatePrintingIds: [],
      },
    ]);

    expect(repos.catalogMutations!.findPrintingIdByIdentity).toHaveBeenCalledWith(
      {
        cardId: "card-uuid",
        shortCode: "OGN-001",
        finish: "foil",
        size: "oversized",
        language: "DE",
        markerSlugs: ["promo"],
      },
      null,
    );
  });

  it("infers an omitted finish from the rarity", async () => {
    const repos = trxRepos();

    await insertNewPrinting(repos as any, "card-uuid", [
      { printingFields: { ...FIELDS, rarity: "epic" }, candidatePrintingIds: [] },
    ]);

    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledWith(
      expect.objectContaining({ finish: "foil" }),
      null,
    );
  });

  it("creates a double-sided printing on an existing second face", async () => {
    const repos = trxRepos({
      catalogMutations: {
        findFaceIdByIdentity: vi.fn(async (): Promise<{ id: string } | undefined> => undefined),
      },
    });

    await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: {
          shortCode: "SGN-T01",
          setId: "sgn",
          rarity: "common",
          artist: "A",
          publicCode: "T01",
        },
        candidatePrintingIds: ["cp-1"],
      },
      { faceId: "face-gold" },
    ]);

    expect(repos.catalogMutations!.findPrintingIdByIdentity).toHaveBeenCalledWith(
      expect.objectContaining({ shortCode: "SGN-T01" }),
      "face-gold",
    );
    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledWith(
      expect.objectContaining({ shortCode: "SGN-T01" }),
      "face-gold",
    );
  });

  it("puts a contributor's photo of the side they named on that side", async () => {
    const repos = trxRepos({
      catalogMutations: {
        findFaceIdByIdentity: vi.fn(async (): Promise<{ id: string } | undefined> => undefined),
      },
      ingest: {
        pairedRows: vi.fn(async () => [
          { pairedWith: "cp-1", faceId: "face-gold", imageUrl: "https://example.test/gold.jpg" },
        ]),
      },
    });

    const created = await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: {
          shortCode: "SGN-T01",
          setId: "sgn",
          rarity: "common",
          artist: "A",
          publicCode: "T01",
        },
        candidatePrintingIds: ["cp-1"],
      },
      { faceId: "face-gold" },
    ]);

    expect(repos.printingImages!.insertImage).toHaveBeenCalledWith(
      "p-uuid",
      "https://example.test/gold.jpg",
      "main",
      expect.anything(),
    );
    expect(created.imageIds).toEqual(["pi-1"]);
  });

  it("leaves the photo out when the reviewer pairs a different side", async () => {
    const repos = trxRepos({
      catalogMutations: {
        findFaceIdByIdentity: vi.fn(async (): Promise<{ id: string } | undefined> => undefined),
      },
      ingest: {
        pairedRows: vi.fn(async () => [
          { pairedWith: "cp-1", faceId: "face-gold", imageUrl: "https://example.test/gold.jpg" },
        ]),
      },
    });

    await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: {
          shortCode: "SGN-T01",
          setId: "sgn",
          rarity: "common",
          artist: "A",
          publicCode: "T01",
        },
        candidatePrintingIds: ["cp-1"],
      },
      { faceId: "face-bomb" },
    ]);

    expect(repos.printingImages!.insertImage).not.toHaveBeenCalled();
  });

  it("rejects a second face that is the printing's own side", async () => {
    const repos = trxRepos({
      catalogMutations: { findFaceIdByIdentity: vi.fn(async () => ({ id: "face-bird" })) },
    });

    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: FIELDS, candidatePrintingIds: [] },
        { faceId: "face-bird" },
      ]),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("400s an existing second face in another language", async () => {
    const repos = trxRepos({
      catalogMutations: {
        findFaceById: vi.fn(async () => ({ id: "face-x", language: "ZH" })),
      },
    });

    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: FIELDS, candidatePrintingIds: [] },
        { faceId: "face-x" },
      ]),
    ).rejects.toMatchObject({ status: 400 });
    expect(repos.catalogMutations!.insertPrinting).not.toHaveBeenCalled();
  });

  it("404s a second side that does not exist", async () => {
    const repos = trxRepos({ catalogMutations: { findFaceById: vi.fn(async () => undefined) } });

    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: FIELDS, candidatePrintingIds: [] },
        { faceId: "face-missing" },
      ]),
    ).rejects.toMatchObject({ status: 404 });
  });

  const GOLD_SIDE = {
    cardId: "gold-card",
    printingFields: {
      shortCode: "RAD-T05",
      setId: "rad",
      rarity: "common",
      artist: "B",
      publicCode: "T05",
      language: "DE",
      imageUrl: "https://example.com/gold.png",
    },
    candidatePrintingIds: ["cp-gold"],
  };

  it("creates a second face that has no printing yet and pairs it in the same call", async () => {
    const findOrInsertFace = vi.fn(async () => "face-gold");
    const repos = trxRepos({ catalogMutations: { findOrInsertFace } });

    const result = await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: { ...FIELDS, language: "DE", imageUrl: "https://example.com/bomb.png" },
        candidatePrintingIds: ["cp-1"],
      },
      GOLD_SIDE,
    ]);

    expect(findOrInsertFace).toHaveBeenCalledWith(
      expect.objectContaining({ cardId: "gold-card", shortCode: "RAD-T05", language: "DE" }),
    );
    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledWith(
      expect.objectContaining({ cardId: "card-uuid", shortCode: "OGN-001" }),
      "face-gold",
    );
    expect(repos.sets!.upsert).toHaveBeenCalledWith("rad", "rad");
    expect(repos.printingImages!.insertImage).toHaveBeenCalledWith(
      "p-uuid",
      "https://example.com/gold.png",
      "main",
      "front",
    );
    expect(result.imageIds).toHaveLength(2);
    expect(repos.candidateCards!.linkAndCheckCandidatePrintings).toHaveBeenCalledWith(
      ["cp-1"],
      "p-uuid",
    );
    expect(repos.candidateCards!.linkAndCheckCandidatePrintings).toHaveBeenCalledWith(
      ["cp-gold"],
      "p-uuid",
    );
  });

  it("400s a new second face in another language before writing anything", async () => {
    const findOrInsertFace = vi.fn(async () => "face-gold");
    const repos = trxRepos({ catalogMutations: { findOrInsertFace } });

    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: FIELDS, candidatePrintingIds: [] },
        GOLD_SIDE,
      ]),
    ).rejects.toMatchObject({ status: 400 });
    expect(findOrInsertFace).not.toHaveBeenCalled();
  });

  it("judges the new second face's links by the printing's size", async () => {
    const goldRow = {
      id: "cp-gold",
      liveCardId: "gold-card",
      shortCode: "RAD-T05",
      finish: "normal",
      rarity: "common",
      markerSlugs: [],
      language: "DE",
      size: "oversized",
    };
    const repos = trxRepos({
      catalogMutations: { findOrInsertFace: vi.fn(async () => "face-gold") },
      candidateCards: {
        linkIdentitiesForCandidatePrintings: vi.fn(async (ids: readonly string[]) =>
          ids.includes("cp-gold") ? [goldRow] : [],
        ),
      },
    });

    await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: { ...FIELDS, language: "DE", size: "oversized" },
        candidatePrintingIds: [],
      },
      GOLD_SIDE,
    ]);

    expect(repos.candidateCards!.linkAndCheckCandidatePrintings).toHaveBeenCalledWith(
      ["cp-gold"],
      "p-uuid",
    );
    expect(repos.candidateCards!.upsertPrintingLinkOverrides).not.toHaveBeenCalled();
  });

  it("409s a new second face whose code belongs to another card", async () => {
    const findOrInsertFace = vi.fn(async () => "face-gold");
    const getPrintingCardIdByComposite = vi.fn(async (shortCode: string) =>
      shortCode === "RAD-T05" ? { cardId: "someone-else" } : null,
    );
    const repos = trxRepos({
      catalogMutations: { findOrInsertFace, getPrintingCardIdByComposite },
    });

    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: { ...FIELDS, language: "DE" }, candidatePrintingIds: [] },
        GOLD_SIDE,
      ]),
    ).rejects.toThrow('Printing "RAD-T05:normal:DE" already belongs to a different card');
    expect(findOrInsertFace).not.toHaveBeenCalled();
  });

  it("400s a new second face that misses a required field", async () => {
    const repos = trxRepos({ catalogMutations: { findOrInsertFace: vi.fn() } });

    await expect(
      insertNewPrinting(repos as any, "card-uuid", [
        { printingFields: { ...FIELDS, language: "DE" }, candidatePrintingIds: [] },
        { ...GOLD_SIDE, printingFields: { ...GOLD_SIDE.printingFields, artist: "" } },
      ]),
    ).rejects.toThrow("artist");
  });

  it("creates a printing, syncs the channel join, attaches the image and links candidates", async () => {
    const repos = trxRepos();

    const result = await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: {
          ...FIELDS,
          setName: "Origins",
          rarity: "common",
          imageUrl: "https://example.com/img.png",
          markerSlugs: ["promo"],
          distributionChannelSlugs: ["worlds-2025"],
        },
        candidatePrintingIds: ["cp-1"],
      },
    ]);

    expect(result).toEqual({ printingId: "p-uuid", imageIds: ["pi-1"] });
    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledWith(
      expect.objectContaining({ markerSlugs: ["promo"] }),
      null,
    );
    expect(repos.distributionChannels!.setForPrinting).toHaveBeenCalledWith("p-uuid", [
      { channelId: "ch-1" },
    ]);
    expect(repos.printingImages!.insertImage).toHaveBeenCalledWith(
      "p-uuid",
      "https://example.com/img.png",
      "main",
      "front",
    );
    expect(repos.candidateCards!.linkAndCheckCandidatePrintings).toHaveBeenCalledWith(
      ["cp-1"],
      "p-uuid",
    );
  });

  function linkedCandidate(overrides: Record<string, unknown>) {
    return {
      id: "cp-1",
      shortCode: "OGN-001",
      finish: null,
      rarity: "common",
      markerSlugs: [],
      language: null,
      size: null,
      liveCardId: "card-uuid",
      ...overrides,
    };
  }

  function reposWithLinked(overrides: Record<string, unknown>) {
    return trxRepos({
      candidateCards: {
        linkIdentitiesForCandidatePrintings: vi.fn(async () => [linkedCandidate(overrides)]),
      },
    });
  }

  it("pins a candidate accepted with an edited finish so later uploads keep the link", async () => {
    const repos = reposWithLinked({ finish: "foil" });

    await insertNewPrinting(repos as any, "card-uuid", [
      { printingFields: { ...FIELDS, finish: "normal" }, candidatePrintingIds: ["cp-1"] },
    ]);

    expect(repos.candidateCards!.upsertPrintingLinkOverrides).toHaveBeenCalledWith(
      ["cp-1"],
      "p-uuid",
    );
  });

  it("pins a candidate accepted onto another card than its name resolves to", async () => {
    const repos = reposWithLinked({ liveCardId: "other-card-uuid" });

    await insertNewPrinting(repos as any, "card-uuid", [
      { printingFields: FIELDS, candidatePrintingIds: ["cp-1"] },
    ]);

    expect(repos.candidateCards!.upsertPrintingLinkOverrides).toHaveBeenCalledWith(
      ["cp-1"],
      "p-uuid",
    );
  });

  it("does not pin a candidate whose own values resolve to the created printing", async () => {
    const repos = reposWithLinked({ shortCode: "ogn-001" });

    await insertNewPrinting(repos as any, "card-uuid", [
      { printingFields: FIELDS, candidatePrintingIds: ["cp-1"] },
    ]);

    expect(repos.candidateCards!.linkAndCheckCandidatePrintings).toHaveBeenCalledOnce();
    expect(repos.candidateCards!.upsertPrintingLinkOverrides).not.toHaveBeenCalled();
  });

  it("links nothing for a manual entry", async () => {
    const repos = trxRepos();

    await insertNewPrinting(repos as any, "card-uuid", [
      { printingFields: FIELDS, candidatePrintingIds: [] },
    ]);

    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledTimes(1);
    expect(repos.candidateCards!.linkAndCheckCandidatePrintings).not.toHaveBeenCalled();
  });

  it("puts the image on the accepted card's side when it sorts second", async () => {
    const repos = trxRepos({ catalogMutations: { sideOfFace: vi.fn(async () => 2) } });

    await insertNewPrinting(repos as any, "card-uuid", [
      {
        printingFields: { ...FIELDS, imageUrl: "https://example.com/gold.png" },
        candidatePrintingIds: [],
      },
      { faceId: "face-bird" },
    ]);

    expect(repos.catalogMutations!.sideOfFace).toHaveBeenCalledWith("p-uuid", "face-1");
    expect(repos.printingImages!.insertImage).toHaveBeenCalledWith(
      "p-uuid",
      "https://example.com/gold.png",
      "main",
      "back",
    );
  });

  it("inserts no image and returns no image ids when imageUrl is absent", async () => {
    const repos = trxRepos();

    const result = await insertNewPrinting(repos as any, "card-uuid", [
      { printingFields: FIELDS, candidatePrintingIds: ["cp-1"] },
    ]);

    expect(repos.printingImages!.insertImage).not.toHaveBeenCalled();
    expect(result.imageIds).toEqual([]);
  });

  const uniqueViolation = (constraint: string) =>
    Object.assign(new Error("duplicate key"), { code: "23505", constraint_name: constraint });

  function failingCommit(repos: unknown, error: Error): Transact {
    return async (fn) => {
      await fn(repos as any);
      throw error;
    };
  }

  it("turns a concurrent duplicate caught at commit into the same 409", async () => {
    const transact = failingCommit(trxRepos(), uniqueViolation("uq_faces_identity"));

    await expect(
      createNewPrinting(transact, "card-uuid", [
        { printingFields: { ...FIELDS, finish: "foil" }, candidatePrintingIds: ["cp-1"] },
      ]),
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining(
        'This card already has a printing with short code "OGN-001" (foil, standard, EN, no markers)',
      ),
    });
  });

  it("creates several printings in one transaction", async () => {
    const repos = trxRepos();
    const transact = vi.fn(async (fn: (trx: unknown) => Promise<unknown>) => fn(repos));

    const created = await createNewPrintings(transact as unknown as Transact, "card-uuid", [
      [{ printingFields: FIELDS, candidatePrintingIds: ["cp-1"] }],
      [{ printingFields: { ...FIELDS, finish: "foil" }, candidatePrintingIds: ["cp-2"] }],
    ]);

    expect(transact).toHaveBeenCalledOnce();
    expect(repos.catalogMutations!.insertPrinting).toHaveBeenCalledTimes(2);
    expect(created.map((printing) => printing.printingId)).toEqual(["p-uuid", "p-uuid"]);
  });

  it("names the group whose insert hit a duplicate", async () => {
    const repos = trxRepos({
      catalogMutations: {
        insertPrinting: vi
          .fn()
          .mockResolvedValueOnce("p-uuid")
          .mockRejectedValueOnce(uniqueViolation("uq_faces_identity")),
      },
    });
    const transact = (async (fn: (trx: unknown) => Promise<unknown>) => fn(repos)) as Transact;

    await expect(
      createNewPrintings(transact, "card-uuid", [
        [{ printingFields: FIELDS, candidatePrintingIds: ["cp-1"] }],
        [{ printingFields: { ...FIELDS, shortCode: "OGN-002" }, candidatePrintingIds: ["cp-2"] }],
      ]),
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('short code "OGN-002"'),
    });
  });

  it("gives a duplicate caught at commit across several groups the generic message", async () => {
    const transact = failingCommit(trxRepos(), uniqueViolation("uq_printings_identity"));

    await expect(
      createNewPrintings(transact, "card-uuid", [
        [{ printingFields: FIELDS, candidatePrintingIds: ["cp-1"] }],
        [{ printingFields: { ...FIELDS, shortCode: "OGN-002" }, candidatePrintingIds: ["cp-2"] }],
      ]),
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("Another printing already has that code"),
    });
  });

  it("passes any other commit failure through", async () => {
    const error = uniqueViolation("uq_something_else");
    const transact = failingCommit(trxRepos(), error);

    await expect(
      createNewPrinting(transact, "card-uuid", [
        { printingFields: FIELDS, candidatePrintingIds: [] },
      ]),
    ).rejects.toBe(error);
  });

  it("maps the duplicate for a transaction that creates printings among other writes", async () => {
    const guarded = withPrintingIdentityConflicts(
      failingCommit({}, uniqueViolation("uq_printings_identity")),
    );

    await expect(guarded(async () => "done")).rejects.toMatchObject({
      status: 409,
      code: "CONFLICT",
    });
  });
});
