import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Repos } from "../../../deps.js";
import { mockIo, mockUnlink, resetImageMocks } from "../../../test/image-mocks.js";
import {
  outcomeForCheckedSubmission,
  rejectIgnoredSubmission,
  reopenUnignoredSubmission,
  resolveCheckedSubmissions,
  settleWhenDecided,
} from "./card-submission-outcomes.js";

const NOW = new Date("2026-08-13T12:00:00Z");
const ADMIN_ID = "admin-1";

interface StubOptions {
  pending?: unknown[];
  reviewState?: { checked: boolean; uncheckedPrintings: number };
  proposal?: unknown;
  liveCard?: { id: string; slug: string } | null;
  currentlyDiffering?: string[];
  candidateImageUrls?: string[];
  urlsInUse?: string[];
  otherCandidateUrls?: string[];
  linkedImageAttached?: boolean;
}

beforeEach(() => {
  resetImageMocks();
});

function stubRepos(options: StubOptions = {}) {
  const resolve = vi.fn().mockResolvedValue(true);
  const reopen = vi.fn();
  const candidateCardId = "cc-1";
  const repos = {
    cardSubmissions: {
      pendingByCandidateCardIds: vi.fn(async () => options.pending ?? []),
      getByExternalId: vi.fn(async () => null),
      liveCardByNormName: vi.fn(async () => options.liveCard ?? null),
      liveSnapshot: vi.fn(async () => ({
        snapshot: {
          card: options.liveCard
            ? {
                name: "Jinx",
                type: "unit",
                might: null,
                energy: null,
                power: null,
                mightBonus: null,
                tags: [],
              }
            : null,
          printings: new Map(),
          printingsById: new Map(),
        },
        cardSlug: options.liveCard?.slug ?? null,
      })),
      resolve,
      resolvePending: resolve,
      reopen,
      candidatePrintingImageUrls: vi.fn(async () => options.candidateImageUrls ?? []),
      candidateImageUrlsInUse: vi.fn(async () => new Set(options.otherCandidateUrls)),
    },
    submissionUploads: { deleteByUrls: vi.fn(async () => undefined) },
    printingImages: {
      originalUrlsInUse: vi.fn(async () => new Set(options.urlsInUse)),
      linkedImageAttached: vi.fn(async () => options.linkedImageAttached ?? false),
    },
    candidateCards: {
      reviewStateForCandidates: vi.fn(
        async () =>
          new Map([
            [candidateCardId, options.reviewState ?? { checked: true, uncheckedPrintings: 0 }],
          ]),
      ),
      proposalForCandidate: vi.fn(
        async () => options.proposal ?? { card: { name: "Jinx" }, printings: [] },
      ),
    },
  } as unknown as Repos;
  return { repos, resolve, reopen };
}

function pendingSubmission(proposedDiff: string[]) {
  return { id: "sub-1", candidateCardId: "cc-1", status: "pending", proposedDiff };
}

describe("outcomeForCheckedSubmission", () => {
  it("calls an empty proposal already_correct", () => {
    expect(outcomeForCheckedSubmission(0, 0, false)).toBe("already_correct");
  });

  it("calls a partly adopted proposal accepted", () => {
    expect(outcomeForCheckedSubmission(3, 1, false)).toBe("accepted");
  });

  it("calls an unadopted proposal not_applied", () => {
    expect(outcomeForCheckedSubmission(2, 0, false)).toBe("not_applied");
  });

  it("calls an attached photo accepted whatever the diff says", () => {
    expect(outcomeForCheckedSubmission(0, 0, true)).toBe("accepted");
    expect(outcomeForCheckedSubmission(2, 0, true)).toBe("accepted");
  });
});

describe("resolveCheckedSubmissions", () => {
  it("does nothing without candidates", async () => {
    const { repos, resolve } = stubRepos();
    expect(
      await resolveCheckedSubmissions(repos, {
        candidateCardIds: [],
        adminUserId: ADMIN_ID,
        now: NOW,
        io: mockIo,
      }),
    ).toEqual([]);
    expect(resolve).not.toHaveBeenCalled();
  });

  it("accepts a submission whose proposal the catalog now matches", async () => {
    const { repos, resolve } = stubRepos({
      pending: [pendingSubmission(["card.new"])],
      liveCard: { id: "card-1", slug: "jinx" },
    });

    expect(
      await resolveCheckedSubmissions(repos, {
        candidateCardIds: ["cc-1"],
        adminUserId: ADMIN_ID,
        now: NOW,
        io: mockIo,
      }),
    ).toEqual(["sub-1"]);
    expect(resolve).toHaveBeenCalledWith(
      "sub-1",
      {
        status: "accepted",
        resolvedAt: NOW,
        resolvedByUserId: ADMIN_ID,
        acceptedCardId: "card-1",
      },
      "cc-1",
    );
  });

  it("marks a submission that proposed nothing as already_correct", async () => {
    const { repos, resolve } = stubRepos({ pending: [pendingSubmission([])] });

    await resolveCheckedSubmissions(repos, {
      candidateCardIds: ["cc-1"],
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });
    expect(resolve).toHaveBeenCalledWith(
      "sub-1",
      expect.objectContaining({ status: "already_correct", acceptedCardId: null }),
      "cc-1",
    );
  });

  it("marks a still-unmatched proposal as not_applied", async () => {
    const { repos, resolve } = stubRepos({
      pending: [pendingSubmission(["card.new"])],
      liveCard: null,
    });

    expect(
      await resolveCheckedSubmissions(repos, {
        candidateCardIds: ["cc-1"],
        adminUserId: ADMIN_ID,
        now: NOW,
        io: mockIo,
      }),
    ).toEqual([]);
    expect(resolve).toHaveBeenCalledWith(
      "sub-1",
      expect.objectContaining({ status: "not_applied" }),
      "cc-1",
    );
  });

  it("waits for the printings before settling a submission", async () => {
    const { repos, resolve } = stubRepos({
      pending: [pendingSubmission(["card.new"])],
      reviewState: { checked: true, uncheckedPrintings: 2 },
    });

    expect(
      await resolveCheckedSubmissions(repos, {
        candidateCardIds: ["cc-1"],
        adminUserId: ADMIN_ID,
        now: NOW,
        io: mockIo,
      }),
    ).toEqual([]);
    expect(resolve).not.toHaveBeenCalled();
  });

  it("waits for the card itself to be checked", async () => {
    const { repos, resolve } = stubRepos({
      pending: [pendingSubmission(["card.new"])],
      reviewState: { checked: false, uncheckedPrintings: 0 },
    });

    await resolveCheckedSubmissions(repos, {
      candidateCardIds: ["cc-1"],
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("skips a submission whose staging row is gone", async () => {
    const { repos, resolve } = stubRepos({
      pending: [{ id: "sub-1", candidateCardId: null, status: "pending", proposedDiff: [] }],
    });

    await resolveCheckedSubmissions(repos, {
      candidateCardIds: ["cc-1"],
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("deletes the uploads of a submission that was not applied", async () => {
    const upload = "/media/submissions/0198f000-0000-7000-8000-00000000000a.jpg";
    const { repos } = stubRepos({
      pending: [pendingSubmission(["card.new"])],
      liveCard: null,
      candidateImageUrls: [upload, "https://example.test/photo.jpg"],
    });

    await resolveCheckedSubmissions(repos, {
      candidateCardIds: ["cc-1"],
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });

    expect(mockUnlink).toHaveBeenCalledTimes(1);
    expect(String(mockUnlink.mock.calls[0]?.[0])).toContain(
      "submissions/0198f000-0000-7000-8000-00000000000a.jpg",
    );
  });

  it("accepts a photo an image_files row now points at, and keeps the upload", async () => {
    const upload = "/media/submissions/0198f000-0000-7000-8000-00000000000b.png";
    const { repos, resolve } = stubRepos({
      pending: [pendingSubmission([])],
      liveCard: { id: "card-1", slug: "jinx" },
      candidateImageUrls: [upload],
      urlsInUse: [upload],
    });

    await resolveCheckedSubmissions(repos, {
      candidateCardIds: ["cc-1"],
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });

    expect(resolve).toHaveBeenCalledWith(
      "sub-1",
      {
        status: "accepted",
        resolvedAt: NOW,
        resolvedByUserId: ADMIN_ID,
        acceptedCardId: "card-1",
      },
      "cc-1",
    );
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  it("accepts a pasted image URL attached to the linked printing", async () => {
    const { repos, resolve } = stubRepos({
      pending: [pendingSubmission([])],
      liveCard: { id: "card-1", slug: "jinx" },
      candidateImageUrls: ["https://example.test/jinx.png"],
      linkedImageAttached: true,
    });

    await resolveCheckedSubmissions(repos, {
      candidateCardIds: ["cc-1"],
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });

    expect(resolve).toHaveBeenCalledWith(
      "sub-1",
      expect.objectContaining({ status: "accepted" }),
      "cc-1",
    );
  });

  it("leaves a pasted image URL that was not attached at already_correct", async () => {
    const { repos, resolve } = stubRepos({
      pending: [pendingSubmission([])],
      liveCard: { id: "card-1", slug: "jinx" },
      candidateImageUrls: ["https://example.test/jinx.png"],
    });

    await resolveCheckedSubmissions(repos, {
      candidateCardIds: ["cc-1"],
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });

    expect(resolve).toHaveBeenCalledWith(
      "sub-1",
      expect.objectContaining({ status: "already_correct" }),
      "cc-1",
    );
  });

  it("leaves a photo nothing points at at already_correct", async () => {
    const upload = "/media/submissions/0198f000-0000-7000-8000-00000000000e.jpg";
    const { repos, resolve } = stubRepos({
      pending: [pendingSubmission([])],
      liveCard: { id: "card-1", slug: "jinx" },
      candidateImageUrls: [upload],
    });

    await resolveCheckedSubmissions(repos, {
      candidateCardIds: ["cc-1"],
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });

    expect(resolve).toHaveBeenCalledWith(
      "sub-1",
      expect.objectContaining({ status: "already_correct" }),
      "cc-1",
    );
    expect(mockUnlink).toHaveBeenCalledTimes(1);
  });

  it("keeps the uploads of an accepted submission", async () => {
    const { repos } = stubRepos({
      pending: [pendingSubmission(["card.new"])],
      liveCard: { id: "card-1", slug: "jinx" },
      candidateImageUrls: ["/media/submissions/0198f000-0000-7000-8000-00000000000c.jpg"],
    });

    await resolveCheckedSubmissions(repos, {
      candidateCardIds: ["cc-1"],
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });

    expect(mockUnlink).not.toHaveBeenCalled();
  });
});

describe("rejectIgnoredSubmission", () => {
  it("rejects the submission behind the ignored key", async () => {
    const { repos, resolve } = stubRepos();
    repos.cardSubmissions.getByExternalId = vi.fn(
      async () => ({ id: "sub-1", status: "pending" }) as never,
    );

    await rejectIgnoredSubmission(repos, {
      provider: "usersubmission",
      externalId: "jinx--20260813-1200--u1",
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });
    expect(resolve).toHaveBeenCalledWith(
      "sub-1",
      {
        status: "rejected",
        resolvedAt: NOW,
        resolvedByUserId: ADMIN_ID,
      },
      "jinx--20260813-1200--u1",
    );
  });

  it("deletes the uploads of the rejected submission", async () => {
    const { repos } = stubRepos({
      candidateImageUrls: ["/media/submissions/0198f000-0000-7000-8000-00000000000d.jpg"],
    });
    repos.cardSubmissions.getByExternalId = vi.fn(
      async () => ({ id: "sub-1", status: "pending", candidateCardId: "cc-1" }) as never,
    );

    await rejectIgnoredSubmission(repos, {
      provider: "usersubmission",
      externalId: "jinx--20260813-1200--u1",
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });

    expect(mockUnlink).toHaveBeenCalledTimes(1);
  });

  it("keeps a photo another pending submission still shows", async () => {
    const photo = "/media/submissions/0198f000-0000-7000-8000-00000000000e.jpg";
    const { repos } = stubRepos({ candidateImageUrls: [photo], otherCandidateUrls: [photo] });
    repos.cardSubmissions.getByExternalId = vi.fn(
      async () => ({ id: "sub-1", status: "pending", candidateCardId: "cc-1" }) as never,
    );

    await rejectIgnoredSubmission(repos, {
      provider: "usersubmission",
      externalId: "jinx--20260813-1200--u1",
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });

    expect(repos.cardSubmissions.candidateImageUrlsInUse).toHaveBeenCalledWith([photo], "cc-1");
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  it("no-ops for a scraped provider with no ledger row", async () => {
    const { repos, resolve } = stubRepos();
    await rejectIgnoredSubmission(repos, {
      provider: "tcgplayer",
      externalId: "12345",
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("is idempotent for an already rejected submission", async () => {
    const { repos, resolve } = stubRepos();
    repos.cardSubmissions.getByExternalId = vi.fn(
      async () => ({ id: "sub-1", status: "rejected" }) as never,
    );

    await rejectIgnoredSubmission(repos, {
      provider: "usersubmission",
      externalId: "jinx--20260813-1200--u1",
      adminUserId: ADMIN_ID,
      now: NOW,
      io: mockIo,
    });
    expect(resolve).not.toHaveBeenCalled();
  });
});

describe("reopenUnignoredSubmission", () => {
  it("returns a rejected submission to the queue", async () => {
    const { repos, reopen } = stubRepos();
    repos.cardSubmissions.getByExternalId = vi.fn(
      async () => ({ id: "sub-1", status: "rejected" }) as never,
    );

    await reopenUnignoredSubmission(repos, {
      provider: "usersubmission",
      externalId: "jinx--20260813-1200--u1",
    });
    expect(reopen).toHaveBeenCalledWith("sub-1");
  });

  it("leaves a submission that was never rejected alone", async () => {
    const { repos, reopen } = stubRepos();
    repos.cardSubmissions.getByExternalId = vi.fn(
      async () => ({ id: "sub-1", status: "accepted" }) as never,
    );

    await reopenUnignoredSubmission(repos, {
      provider: "usersubmission",
      externalId: "jinx--20260813-1200--u1",
    });
    expect(reopen).not.toHaveBeenCalled();
  });
});

describe("settleWhenDecided", () => {
  const live = {
    shortCode: "RAD-R02c",
    setId: "RAD",
    rarity: "common",
    artVariant: "normal",
    isSigned: false,
    isOvernumbered: false,
    markerSlugs: ["promo"],
    distributionChannelSlugs: [],
    finish: "foil",
    size: "standard",
    artist: "Kudos Studio",
    publicCode: "RAD-R02-P-EN",
    printedRulesText: null,
    printedEffectText: null,
    flavorText: null,
    language: "EN",
    printedName: null,
    printedYear: null,
    releasedAt: null,
    releasePrecision: null,
    announcedAt: null,
  };

  function linkedRow(candidate: Record<string, unknown>) {
    return {
      id: "cp-1",
      candidateCardId: "cc-1",
      provider: "usersubmission",
      createdAt: NOW,
      printedTotal: null,
      printingId: "printing-1",
      faceId: "face-1",
      side: 1,
      cardSlug: "calm-rune",
      cardName: "Calm Rune",
      printingLabel: "RAD-R02c foil EN",
      faceShortCode: "RAD-R02c",
      candidate: {
        ...live,
        imageUrl: null,
        imageFingerprint: null,
        dismissedValues: {},
        ...candidate,
      },
      live: { ...live, setReleasedAt: null, imageUrls: [], imageFingerprints: [] },
    };
  }

  function settleRepos(options: {
    acceptedCardId: string | null;
    linked?: unknown[];
    attachedUrls?: string[];
  }) {
    const repos = {
      cardSubmissions: {
        pendingByCandidateCardIds: vi.fn(async (): Promise<unknown[]> => [
          { id: "sub-1", candidateCardId: "cc-1", acceptedCardId: options.acceptedCardId },
        ]),
        resolvePending: vi.fn(async () => true),
        candidatePrintingImageUrls: vi.fn(async () => []),
      },
      printingImages: {
        originalUrlsInUse: vi.fn(async () => new Set(options.attachedUrls)),
      },
      candidateCards: {
        checkCandidateCard: vi.fn(),
        checkCandidatePrintingsForCard: vi.fn(),
      },
      workspaceQueue: {
        uncheckedCardDifferences: vi.fn(async () => []),
        uncheckedLinkedPrintings: vi.fn(async () => options.linked ?? []),
        newCandidatePrintings: vi.fn(async () => []),
      },
      keywords: { listCostKeywords: vi.fn(async () => []) },
    };
    return { repos, settle: repos as unknown as Repos };
  }

  const args = { candidateCardId: "cc-1", adminUserId: ADMIN_ID, now: NOW };

  it("keeps the submission open while a proposed field still differs", async () => {
    const { repos, settle } = settleRepos({
      acceptedCardId: "card-1",
      linked: [linkedRow({ publicCode: "RAD-R02c-P-EN" })],
    });

    expect(await settleWhenDecided(settle, mockIo, args)).toEqual({
      submissionId: "sub-1",
      status: "pending",
    });
    expect(repos.candidateCards.checkCandidateCard).not.toHaveBeenCalled();
    expect(repos.candidateCards.checkCandidatePrintingsForCard).not.toHaveBeenCalled();
    expect(repos.cardSubmissions.resolvePending).not.toHaveBeenCalled();
    expect(repos.cardSubmissions.candidatePrintingImageUrls).not.toHaveBeenCalled();
  });

  it("settles as accepted once the rest is decided after an earlier accept", async () => {
    const { repos, settle } = settleRepos({
      acceptedCardId: "card-1",
      linked: [
        linkedRow({
          publicCode: "RAD-R02c-P-EN",
          dismissedValues: { publicCode: "RAD-R02c-P-EN" },
        }),
      ],
    });

    expect(await settleWhenDecided(settle, mockIo, args)).toEqual({
      submissionId: "sub-1",
      status: "accepted",
    });
    expect(repos.candidateCards.checkCandidateCard).toHaveBeenCalledWith("cc-1");
    expect(repos.candidateCards.checkCandidatePrintingsForCard).toHaveBeenCalledWith("cc-1");
    expect(repos.cardSubmissions.resolvePending).toHaveBeenCalledWith(
      "sub-1",
      {
        status: "accepted",
        resolvedAt: NOW,
        resolvedByUserId: ADMIN_ID,
        acceptedCardId: "card-1",
      },
      "cc-1",
    );
  });

  it("settles as not_applied when every field was dismissed", async () => {
    const { repos, settle } = settleRepos({ acceptedCardId: null });

    expect(await settleWhenDecided(settle, mockIo, args)).toEqual({
      submissionId: "sub-1",
      status: "not_applied",
    });
    expect(repos.cardSubmissions.resolvePending).toHaveBeenCalledWith(
      "sub-1",
      expect.objectContaining({ status: "not_applied", acceptedCardId: null }),
      "cc-1",
    );
    expect(repos.cardSubmissions.candidatePrintingImageUrls).toHaveBeenCalledWith("cc-1");
  });

  it("does nothing for a candidate without an open submission", async () => {
    const { repos, settle } = settleRepos({ acceptedCardId: null });
    repos.cardSubmissions.pendingByCandidateCardIds.mockResolvedValue([]);

    expect(await settleWhenDecided(settle, mockIo, args)).toBeNull();
    expect(repos.candidateCards.checkCandidateCard).not.toHaveBeenCalled();
  });

  it("counts an attached image that still awaits rehosting as decided", async () => {
    const { repos, settle } = settleRepos({
      acceptedCardId: "card-1",
      linked: [linkedRow({ imageUrl: "https://uploads.example/rune.png" })],
      attachedUrls: ["https://uploads.example/rune.png"],
    });

    expect(await settleWhenDecided(settle, mockIo, args)).toMatchObject({ status: "accepted" });
    expect(repos.printingImages.originalUrlsInUse).toHaveBeenCalledWith([
      "https://uploads.example/rune.png",
    ]);
  });

  it("keeps a contributed image nobody attached undecided", async () => {
    const { repos, settle } = settleRepos({
      acceptedCardId: "card-1",
      linked: [linkedRow({ imageUrl: "https://uploads.example/rune.png" })],
    });

    expect(await settleWhenDecided(settle, mockIo, args)).toMatchObject({ status: "pending" });
    expect(repos.cardSubmissions.resolvePending).not.toHaveBeenCalled();
  });

  it("reports nothing when a concurrent settle resolved the submission first", async () => {
    const { repos, settle } = settleRepos({ acceptedCardId: "card-1" });
    repos.cardSubmissions.resolvePending.mockResolvedValue(false);

    expect(await settleWhenDecided(settle, mockIo, args)).toBeNull();
    expect(repos.candidateCards.checkCandidateCard).not.toHaveBeenCalled();
  });
});
