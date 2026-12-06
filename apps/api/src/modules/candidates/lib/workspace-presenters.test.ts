import { describe, expect, it } from "vitest";

import {
  encodeFingerprint,
  MARK_STORED_HEIGHT,
  MARK_STORED_WIDTH,
} from "../../../lib/image-fingerprint.js";
import type { ComparablePrintingValues } from "../repositories/candidate-comparison-sql.js";
import type { WorkspaceLinkedPrintingRow } from "../repositories/workspace-queue.js";
import type { WorkspaceQueueSources } from "./workspace-presenters.js";
import {
  buildWorkspaceQueueEntries,
  linkedPrintingDifferences,
  toWorkspaceQueueResponse,
  toWorkspaceEvent,
  toWorkspaceFaceRow,
  toWorkspacePrintingRow,
} from "./workspace-presenters.js";

const T1 = new Date("2026-10-18T09:00:00.000Z");
const T2 = new Date("2026-10-19T09:00:00.000Z");

const LIVE_PRINTING: ComparablePrintingValues = {
  shortCode: "OGN-030",
  setId: "OGN",
  rarity: "rare",
  artVariant: "normal",
  isSigned: false,
  isOvernumbered: false,
  markerSlugs: [],
  distributionChannelSlugs: [],
  finish: "normal",
  size: "standard",
  artist: "Kudos Studio",
  publicCode: "OGN-030/298",
  printedRulesText: "Deal 2 to a unit.",
  printedEffectText: null,
  flavorText: null,
  language: "EN",
  printedName: null,
  printedYear: null,
  releasedAt: "2026-11-01",
  releasePrecision: "month",
  announcedAt: null,
};

function sameLookingFingerprint(): string {
  const mark = new Uint8Array(MARK_STORED_WIDTH * MARK_STORED_HEIGHT).map(
    (_, index) => index % 200,
  );
  return encodeFingerprint({ landscape: false, hash: new Uint8Array(8), mark });
}

function sources(over: Partial<WorkspaceQueueSources> = {}): WorkspaceQueueSources {
  return {
    cardDifferences: [],
    drafts: [],
    linkedPrintings: [],
    newPrintings: [],
    inactiveImages: [],
    submissions: [],
    costKeywords: [],
    ...over,
  };
}

function linked(
  over: Partial<WorkspaceLinkedPrintingRow> = {},
  candidate: Partial<ComparablePrintingValues & { imageUrl: string | null }> = {},
): WorkspaceLinkedPrintingRow {
  return {
    id: "cp-1",
    candidateCardId: "cc-1",
    provider: "provider-a",
    createdAt: T1,
    printedTotal: 298,
    printingId: "printing-1",
    faceId: "face-1",
    side: 1,
    cardSlug: "jinx-loose-cannon",
    cardName: "Jinx, Loose Cannon",
    printingLabel: "OGN-030 normal EN",
    faceShortCode: "OGN-030",
    candidate: {
      ...LIVE_PRINTING,
      imageUrl: null,
      imageFingerprint: null,
      dismissedValues: {},
      ...candidate,
    },
    live: { ...LIVE_PRINTING, setReleasedAt: null, imageUrls: [], imageFingerprints: [] },
    ...over,
  };
}

describe("linkedPrintingDifferences", () => {
  it("finds nothing when the source matches the live face", () => {
    expect(linkedPrintingDifferences(linked(), [])).toEqual({
      faceFields: [],
      printingFields: [],
      newImage: false,
    });
  });

  it("splits printing-level fields from face fields", () => {
    const row = linked({}, { size: "oversized", artist: "Another Artist" });
    expect(linkedPrintingDifferences(row, [])).toEqual({
      faceFields: ["artist"],
      printingFields: ["size"],
      newImage: false,
    });
  });

  it("flags an image the face does not show yet", () => {
    const row = linked({}, { imageUrl: "https://img.example/new.png" });
    expect(linkedPrintingDifferences(row, []).newImage).toBe(true);
  });

  it("flags a contributed image even when it looks like one the face shows", () => {
    const same = sameLookingFingerprint();
    const provided = linked({}, {
      imageUrl: "https://img.example/new.png",
      imageFingerprint: same,
    } as never);
    provided.live.imageFingerprints = [same];
    expect(linkedPrintingDifferences(provided, []).newImage).toBe(false);

    const contributed = linked({ provider: "usersubmission" }, {
      imageUrl: "https://img.example/new.png",
      imageFingerprint: same,
    } as never);
    contributed.live.imageFingerprints = [same];
    expect(linkedPrintingDifferences(contributed, []).newImage).toBe(true);
  });

  it("does not flag an image the face already shows", () => {
    const row = linked({}, { imageUrl: "https://img.example/live.png" });
    row.live.imageUrls = ["https://img.example/live.png"];
    expect(linkedPrintingDifferences(row, []).newImage).toBe(false);
  });
});

describe("buildWorkspaceQueueEntries", () => {
  it("leaves a linked candidate printing without differences out of every queue", () => {
    expect(buildWorkspaceQueueEntries(sources({ linkedPrintings: [linked()] }))).toEqual([]);
  });

  it("puts a printing-level difference only in the Printings queue", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({
        linkedPrintings: [linked({}, { distributionChannelSlugs: ["summoner-skirmish"] })],
      }),
    );
    expect(entries).toEqual([
      {
        item: {
          id: "printing:source-difference:printing-1:provider-a",
          owner: "printing",
          segment: "open",
          ownerId: "printing-1",
          cardSlug: "jinx-loose-cannon",
          cardName: "Jinx, Loose Cannon",
          label: "OGN-030 normal EN",
          reason: "source-difference",
          provider: "provider-a",
          isContributor: false,
          decisions: 1,
          fields: ["distributionChannelSlugs"],
          createdAt: T1.toISOString(),
        },
        printingIds: ["printing-1"],
      },
    ]);
  });

  it("puts a release-date-only difference in the open Printings queue", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({
        linkedPrintings: [
          linked(
            {},
            { releasedAt: "2026-11-14", releasePrecision: "day", announcedAt: "2026-10-01" },
          ),
        ],
      }),
    );
    expect(entries.map((entry) => entry.item)).toEqual([
      expect.objectContaining({
        owner: "printing",
        segment: "open",
        ownerId: "printing-1",
        fields: ["releasedAt", "releasePrecision", "announcedAt"],
      }),
    ]);
  });

  it("puts face-field differences only in the Faces queue", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({ linkedPrintings: [linked({}, { rarity: "epic", artist: "Another Artist" })] }),
    );
    expect(entries.map((entry) => entry.item.id)).toEqual([
      "face:source-difference:face-1:provider-a",
    ]);
    expect(entries[0]?.item).toMatchObject({ owner: "face", ownerId: "face-1", decisions: 2 });
  });

  it("assigns each side of a double-faced printing to its own face and card", () => {
    const front = linked({ id: "cp-front" }, { artist: "Front Artist" });
    const back = linked(
      {
        id: "cp-back",
        candidateCardId: "cc-2",
        faceId: "face-2",
        side: 2,
        cardSlug: "vi-piltover-enforcer",
        cardName: "Vi, Piltover Enforcer",
        faceShortCode: "OGN-031",
      },
      { artist: "Back Artist" },
    );
    const entries = buildWorkspaceQueueEntries(sources({ linkedPrintings: [front, back] }));
    expect(entries.map((entry) => entry.item)).toEqual([
      expect.objectContaining({
        ownerId: "face-1",
        cardSlug: "jinx-loose-cannon",
        label: "OGN-030",
      }),
      expect.objectContaining({
        ownerId: "face-2",
        cardSlug: "vi-piltover-enforcer",
        label: "OGN-031 back",
      }),
    ]);
    expect(entries.every((entry) => entry.printingIds[0] === "printing-1")).toBe(true);
  });

  it("merges rows of one source on one face and counts distinct fields", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({
        linkedPrintings: [
          linked({ id: "cp-1", createdAt: T2, printingId: "printing-1" }, { artist: "A" }),
          linked(
            { id: "cp-2", createdAt: T1, printingId: "printing-2" },
            { artist: "B", rarity: "epic" },
          ),
        ],
      }),
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]?.item).toMatchObject({ decisions: 2, createdAt: T1.toISOString() });
    expect(entries[0]?.printingIds.toSorted()).toEqual(["printing-1", "printing-2"]);
  });

  it("keeps a contributor's printing proposal per submission and marks it", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({
        linkedPrintings: [
          linked({ provider: "usersubmission", candidateCardId: "cc-9" }, { rarity: "epic" }),
        ],
      }),
    );
    expect(entries[0]?.item).toMatchObject({
      id: "face:contributor-proposal:face-1:cc-9",
      reason: "contributor-proposal",
      isContributor: true,
    });
  });

  it("puts card-field differences in the Cards queue", () => {
    const live = {
      name: "Jinx, Loose Cannon",
      types: ["unit"],
      superTypes: ["champion"],
      domains: ["fury"],
      might: 3,
      energy: 4,
      power: 1,
      mightBonus: null,
      tags: ["jinx"],
    };
    const entries = buildWorkspaceQueueEntries(
      sources({
        cardDifferences: [
          {
            id: "cc-1",
            provider: "provider-a",
            createdAt: T1,
            cardSlug: "jinx-loose-cannon",
            cardName: "Jinx, Loose Cannon",
            live,
            candidate: { ...live, might: 4, energy: 5, dismissedValues: {} },
          },
          {
            id: "cc-2",
            provider: "provider-b",
            createdAt: T1,
            cardSlug: "jinx-loose-cannon",
            cardName: "Jinx, Loose Cannon",
            live,
            candidate: { ...live, dismissedValues: {} },
          },
        ],
      }),
    );
    expect(entries.map((entry) => entry.item)).toEqual([
      expect.objectContaining({
        id: "card:source-difference:jinx-loose-cannon:provider-a",
        owner: "card",
        segment: "open",
        decisions: 2,
        fields: expect.any(Array),
      }),
    ]);
  });

  it("groups new-card drafts by normalized name", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({
        drafts: [
          {
            id: "cc-1",
            provider: "provider-b",
            normName: "ahrininetailedfox",
            name: "Ahri",
            createdAt: T2,
          },
          {
            id: "cc-2",
            provider: "usersubmission",
            normName: "ahrininetailedfox",
            name: "Ahri, Nine-Tailed Fox",
            createdAt: T1,
          },
        ],
      }),
    );
    expect(entries.map((entry) => entry.item)).toEqual([
      expect.objectContaining({
        id: "card:new-card:ahrininetailedfox",
        segment: "new",
        cardSlug: null,
        cardName: "Ahri, Nine-Tailed Fox",
        provider: "usersubmission",
        isContributor: true,
        createdAt: T1.toISOString(),
      }),
    ]);
  });

  it("puts an unlinked candidate printing in Printings under New", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({
        newPrintings: [
          {
            id: "cp-7",
            candidateCardId: "cc-7",
            provider: "provider-a",
            createdAt: T1,
            cardSlug: "yasuo-unforgiven",
            cardName: "Yasuo, Unforgiven",
            shortCode: "OGN-205",
            finish: "normal",
            rarity: "rare",
            language: "FR",
            size: null,
            markerSlugs: [],
          },
        ],
      }),
    );
    expect(entries[0]?.item).toMatchObject({
      id: "printing:new-printing:cp-7",
      owner: "printing",
      segment: "new",
      ownerId: "cp-7",
      label: "OGN-205 normal FR",
    });
  });

  it("names the markers of a new printing, so two variants of one code stay apart", () => {
    const row = {
      id: "cp-8",
      candidateCardId: "cc-8",
      provider: "provider-a",
      createdAt: T1,
      cardSlug: "yasuo-unforgiven",
      cardName: "Yasuo, Unforgiven",
      shortCode: "OGN-205",
      finish: "foil",
      rarity: "rare",
      language: "EN",
      size: null,
    };
    const entries = buildWorkspaceQueueEntries(
      sources({
        newPrintings: [
          { ...row, markerSlugs: [] },
          { ...row, id: "cp-9", markerSlugs: ["promo"] },
        ],
      }),
    );

    expect(entries.map((entry) => entry.item.label)).toEqual([
      "OGN-205 foil EN",
      "OGN-205 foil EN promo",
    ]);
  });

  it("labels a new printing without a finish by the one its rarity implies", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({
        newPrintings: [
          {
            id: "cp-8",
            candidateCardId: "cc-8",
            provider: "provider-a",
            createdAt: T1,
            cardSlug: "yasuo-unforgiven",
            cardName: "Yasuo, Unforgiven",
            shortCode: "OGN-206",
            finish: null,
            rarity: "epic",
            language: null,
            size: null,
            markerSlugs: [],
          },
        ],
      }),
    );
    expect(entries[0]?.item).toMatchObject({ label: "OGN-206 foil EN" });
  });

  it("puts an inactive upload in Faces with the printings showing that face", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({
        inactiveImages: [
          {
            faceImageId: "img-1",
            imageFileId: "file-1",
            faceId: "face-3",
            createdAt: T1,
            cardSlug: "teemo-swift-scout",
            cardName: "Teemo, Swift Scout",
            shortCode: "OGN-112",
            printingIds: ["printing-3", "printing-4"],
            isBack: false,
            rehostFailed: false,
          },
        ],
      }),
    );
    expect(entries).toEqual([
      {
        item: expect.objectContaining({
          id: "face:new-image:face-3:img-1",
          owner: "face",
          reason: "new-image",
          provider: null,
        }),
        printingIds: ["printing-3", "printing-4"],
      },
    ]);
  });

  it("files an image whose rehost failed under its own reason", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({
        inactiveImages: [
          {
            faceImageId: "img-1",
            imageFileId: "file-1",
            faceId: "face-3",
            createdAt: T1,
            cardSlug: "teemo-swift-scout",
            cardName: "Teemo, Swift Scout",
            shortCode: "OGN-112",
            printingIds: ["printing-3"],
            isBack: false,
            rehostFailed: true,
          },
        ],
      }),
    );
    expect(entries[0]?.item).toMatchObject({
      id: "face:image-rehost-failed:face-3:img-1",
      reason: "image-rehost-failed",
      isContributor: false,
    });
  });

  it("files a failed pinned substitute under the face, keyed apart from face images", () => {
    const entries = buildWorkspaceQueueEntries(
      sources({
        inactiveImages: [
          {
            faceImageId: null,
            imageFileId: "file-9",
            faceId: "face-3",
            createdAt: T1,
            cardSlug: "teemo-swift-scout",
            cardName: "Teemo, Swift Scout",
            shortCode: "OGN-112",
            printingIds: ["printing-3"],
            isBack: false,
            rehostFailed: true,
          },
        ],
      }),
    );
    expect(entries[0]?.item).toMatchObject({
      id: "face:image-rehost-failed:face-3:substitute-file-9",
      ownerId: "face-3",
      label: "OGN-112 substitute art",
      isContributor: false,
    });
  });

  describe("contributor submissions", () => {
    const submission = {
      id: "sub-1",
      provider: "usersubmission",
      cardName: "Yasuo, Unforgiven",
      candidateCardId: "cc-9",
      cardSlug: "yasuo-unforgiven",
      createdAt: T1,
    };
    const live = {
      name: "Yasuo, Unforgiven",
      types: ["unit"],
      superTypes: ["champion"],
      domains: ["calm"],
      might: 4,
      energy: 5,
      power: 1,
      mightBonus: null,
      tags: ["yasuo"],
    };
    function submissionDifference(candidate: Partial<typeof live>) {
      return {
        id: "cc-9",
        provider: "usersubmission",
        createdAt: T1,
        cardSlug: "yasuo-unforgiven",
        cardName: "Yasuo, Unforgiven",
        live,
        candidate: { ...live, ...candidate, dismissedValues: {} },
      };
    }

    it("lists the card fields that still differ from the live card", () => {
      const entries = buildWorkspaceQueueEntries(
        sources({
          submissions: [submission],
          cardDifferences: [submissionDifference({ might: 5, tags: ["yasuo", "ionia"] })],
        }),
      );
      expect(entries.map((entry) => entry.item)).toEqual([
        expect.objectContaining({
          id: "card:contributor-proposal:yasuo-unforgiven:sub-1",
          owner: "card",
          reason: "contributor-proposal",
          isContributor: true,
          decisions: 2,
          fields: ["might", "tags"],
        }),
      ]);
    });

    it("drops a field the catalog has since adopted", () => {
      const entries = buildWorkspaceQueueEntries(
        sources({
          submissions: [submission],
          cardDifferences: [submissionDifference({ superTypes: ["champion"] })],
        }),
      );
      expect(entries[0]?.item).toMatchObject({ owner: "card", decisions: 1, fields: [] });
    });

    it("skips the card item when its face proposals are queued elsewhere", () => {
      const entries = buildWorkspaceQueueEntries(
        sources({
          submissions: [submission],
          linkedPrintings: [
            linked({ provider: "usersubmission", candidateCardId: "cc-9" }, { rarity: "epic" }),
          ],
        }),
      );
      expect(entries.map((entry) => entry.item.owner)).toEqual(["face"]);
    });

    it("keeps a card item when nothing else is left to settle", () => {
      const entries = buildWorkspaceQueueEntries(sources({ submissions: [submission] }));
      expect(entries[0]?.item).toMatchObject({ owner: "card", decisions: 1 });
    });

    it("leaves a submission without a card to the draft", () => {
      const entries = buildWorkspaceQueueEntries(
        sources({ submissions: [{ ...submission, cardSlug: null }] }),
      );
      expect(entries).toEqual([]);
    });
  });

  describe("listings", () => {
    const listing = {
      marketplace: "cardmarket" as const,
      externalId: 812,
      finish: "foil",
      language: null,
      productName: "Jinx Loose Cannon",
      createdAt: T1,
    };
    const suggested = {
      ...listing,
      printingId: "printing-1",
      printingLabel: "OGN-030 foil EN",
      cardSlug: "jinx-loose-cannon",
      cardName: "Jinx, Loose Cannon",
      score: 150,
      strength: "strong" as const,
    };

    it("puts a suggested listing on its printing's Open queue", () => {
      const entries = buildWorkspaceQueueEntries(
        sources({ listings: { suggested: [suggested], unmatched: [] } }),
      );
      expect(entries).toEqual([
        {
          item: {
            id: "printing:listing:printing-1:cardmarket",
            owner: "printing",
            segment: "open",
            ownerId: "printing-1",
            reason: "listing",
            cardSlug: "jinx-loose-cannon",
            cardName: "Jinx, Loose Cannon",
            label: "OGN-030 foil EN",
            provider: "Cardmarket",
            isContributor: false,
            decisions: 1,
            fields: ["listing"],
            createdAt: T1.toISOString(),
          },
          printingIds: ["printing-1"],
        },
      ]);
    });

    it("folds two listings from one marketplace on a printing into one item", () => {
      const entries = buildWorkspaceQueueEntries(
        sources({
          listings: {
            suggested: [suggested, { ...suggested, externalId: 813, createdAt: T2 }],
            unmatched: [],
          },
        }),
      );
      expect(entries.map((entry) => entry.item.id)).toEqual([
        "printing:listing:printing-1:cardmarket",
      ]);
      expect(entries[0]?.item.createdAt).toBe(T1.toISOString());
    });

    it("puts a listing that matches no card on the printing New queue under its SKU key", () => {
      const entries = buildWorkspaceQueueEntries(
        sources({
          listings: {
            suggested: [],
            unmatched: [
              {
                ...listing,
                productName: "Riftbound Promo Pack Vol. 2",
                language: "FR",
                card: null,
              },
            ],
          },
        }),
      );
      expect(entries.map((entry) => entry.item)).toMatchObject([
        {
          owner: "printing",
          segment: "new",
          ownerId: "listing:cardmarket:812:foil:FR",
          cardSlug: null,
          cardName: "Riftbound Promo Pack Vol. 2",
          label: "Riftbound Promo Pack Vol. 2 · foil FR",
          provider: "Cardmarket",
          decisions: 1,
          fields: [],
        },
      ]);
    });

    it("folds a card's unmatched listings into one item counting its missing variants", () => {
      const card = { slug: "jinx-loose-cannon", name: "Jinx, Loose Cannon" };
      const at = (externalId: number, over: object) => ({
        ...listing,
        externalId,
        card,
        createdAt: T2,
        ...over,
      });
      const entries = buildWorkspaceQueueEntries(
        sources({
          listings: {
            suggested: [],
            unmatched: [
              at(1, { marketplace: "cardtrader", language: "FR" }),
              at(2, { marketplace: "cardnexus", language: "FR", createdAt: T1 }),
              at(3, { marketplace: "cardtrader", language: "SC", finish: "normal" }),
              at(4, { marketplace: "cardtrader", language: "FR" }),
            ],
          },
        }),
      );
      expect(entries).toEqual([
        {
          item: {
            id: "printing:listing:listing-card:jinx-loose-cannon",
            owner: "printing",
            segment: "new",
            ownerId: "listing-card:jinx-loose-cannon",
            reason: "listing",
            cardSlug: "jinx-loose-cannon",
            cardName: "Jinx, Loose Cannon",
            label: "Jinx, Loose Cannon",
            provider: null,
            isContributor: false,
            decisions: 2,
            fields: [],
            variants: [
              { language: "FR", finish: "foil", count: 3 },
              { language: "SC", finish: "normal", count: 1 },
            ],
            createdAt: T1.toISOString(),
          },
          printingIds: [],
        },
      ]);
    });

    it("names the marketplace when every listing of a card comes from one", () => {
      const card = { slug: "jinx-loose-cannon", name: "Jinx, Loose Cannon" };
      const entries = buildWorkspaceQueueEntries(
        sources({
          listings: {
            suggested: [],
            unmatched: [
              { ...listing, card },
              { ...listing, externalId: 813, card },
            ],
          },
        }),
      );
      expect(entries.map((entry) => entry.item)).toMatchObject([
        {
          provider: "Cardmarket",
          decisions: 1,
          variants: [{ language: null, finish: "foil", count: 2 }],
        },
      ]);
    });
  });
});

describe("toWorkspaceQueueResponse", () => {
  const item = (over: object) => ({
    id: "x",
    owner: "card" as const,
    segment: "open" as const,
    ownerId: "x",
    cardSlug: null,
    cardName: "X",
    label: "X",
    reason: "source-difference" as const,
    provider: null,
    isContributor: false,
    decisions: 1,
    fields: [],
    createdAt: T2.toISOString(),
    ...over,
  });

  it("orders items oldest first", () => {
    const response = toWorkspaceQueueResponse([
      item({ id: "late" }),
      item({ id: "early", createdAt: T1.toISOString() }),
    ]);
    expect(response.items.map((row) => row.id)).toEqual(["early", "late"]);
  });
});

describe("toWorkspacePrintingRow", () => {
  const row = {
    id: "printing-1",
    cardSlug: "jinx-loose-cannon",
    cardName: "Jinx, Loose Cannon",
    cardType: "unit",
    setName: "Origins",
    shortCode: "OGN-030",
    publicCode: "OGN-030/298",
    language: "EN",
    rarity: "rare",
    finish: "foil",
    imageUrl: null,
    faceCount: 2,
    isDoubleSided: true,
    pairedFace: null,
    imageCount: 3,
    markers: ["Promo"],
    channelLabel: "Organized play › Skirmish",
    status: "announced" as const,
    updatedAt: T1,
  };

  it("maps a printing row with its face count and badges", () => {
    expect(toWorkspacePrintingRow(row)).toEqual({
      id: "printing-1",
      cardSlug: "jinx-loose-cannon",
      cardName: "Jinx, Loose Cannon",
      cardType: "unit",
      setName: "Origins",
      shortCode: "OGN-030",
      publicCode: "OGN-030/298",
      language: "EN",
      rarity: "rare",
      finish: "foil",
      imageUrl: null,
      faceCount: 2,
      isDoubleSided: true,
      pairedFace: null,
      imageCount: 3,
      markers: ["Promo"],
      channelLabel: "Organized play › Skirmish",
      status: "announced",
      updatedAt: T1.toISOString(),
    });
  });

  it("marks promo and own printings for a desk caller", () => {
    const desk = { promoIds: new Set(["printing-1"]), createdIds: new Set<string>() };
    expect(toWorkspacePrintingRow(row, desk)).toMatchObject({
      isPromo: true,
      createdByMe: false,
    });
  });

  it("leaves the desk flags off for a reviewer", () => {
    expect(toWorkspacePrintingRow(row)).not.toHaveProperty("isPromo");
  });
});

describe("toWorkspaceFaceRow", () => {
  it("maps a face row with its printing count and image state", () => {
    const row = {
      id: "face-1",
      cardSlug: "jinx-loose-cannon",
      cardName: "Jinx, Loose Cannon",
      cardType: "unit",
      setName: "Origins",
      shortCode: "OGN-030",
      language: "EN",
      finish: "foil",
      imageUrl: null,
      printingCount: 2,
      artist: "Kudos Studio",
      rarity: "rare",
      artVariant: "normal",
      imageState: "substitute" as const,
      updatedAt: T1,
    };
    const mapped = toWorkspaceFaceRow(row);
    expect(mapped).toMatchObject({
      printingCount: 2,
      artist: "Kudos Studio",
      rarity: "rare",
      artVariant: "normal",
      imageState: "substitute",
    });
    expect(mapped).not.toHaveProperty("faceCount");
  });
});

describe("toWorkspaceEvent", () => {
  const event = {
    id: "event-1",
    actorUserId: "user-1",
    actorName: "Jinx",
    oldValues: { artist: "A" },
    newValues: { artist: "B" },
    action: "printing.accept-field",
    entityType: "printing",
    entityId: "printing-1",
    entityLabel: "OGN-030",
    cardSlug: "jinx-loose-cannon",
    createdAt: T1,
  };

  it("labels an event by its entity label and keeps who changed what", () => {
    expect(toWorkspaceEvent(event)).toEqual({
      id: "event-1",
      actorUserId: "user-1",
      actorName: "Jinx",
      actorEmail: null,
      entityLabel: "OGN-030",
      oldValues: { artist: "A" },
      newValues: { artist: "B" },
      action: "printing.accept-field",
      label: "OGN-030",
      entityType: "printing",
      entityId: "printing-1",
      cardSlug: "jinx-loose-cannon",
      createdAt: T1.toISOString(),
    });
  });

  it("falls back to the card slug, then the entity id", () => {
    expect(toWorkspaceEvent({ ...event, entityLabel: null }).label).toBe("jinx-loose-cannon");
    expect(toWorkspaceEvent({ ...event, entityLabel: null, cardSlug: null }).label).toBe(
      "printing-1",
    );
    expect(
      toWorkspaceEvent({ ...event, entityLabel: null, cardSlug: null, entityId: null }).label,
    ).toBe("");
  });
});
