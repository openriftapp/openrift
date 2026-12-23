import { describe, expect, it } from "vitest";

import type { CardSubmissionRow } from "../repositories/card-submissions.js";
import {
  presentPendingDetail,
  toAdminCardSubmission,
  toCardSubmissionStatus,
} from "./card-submission-presenters.js";

const ROW = {
  id: "sub-1",
  userId: "user-1",
  provider: "usersubmission",
  externalId: "jinx--20260813-1200--user-1",
  candidateCardId: "cc-1",
  kind: "correction",
  cardName: "Jinx",
  cardSlug: "jinx",
  note: "Saw it on the back of the box.",
  proposedDiff: ["card.energy"],
  status: "accepted",
  resolutionReason: null,
  resolutionNote: null,
  resolvedAt: new Date("2026-08-13T12:00:00Z"),
  resolvedByUserId: "admin-1",
  acceptedCardId: "card-1",
  createdAt: new Date("2026-08-12T09:30:00Z"),
  updatedAt: new Date("2026-08-13T12:00:00Z"),
} as unknown as CardSubmissionRow;

describe("toCardSubmissionStatus", () => {
  it("maps a resolved submission to the contributor shape", () => {
    expect(toCardSubmissionStatus(ROW)).toEqual({
      id: "sub-1",
      kind: "correction",
      cardName: "Jinx",
      cardSlug: "jinx",
      status: "accepted",
      note: "Saw it on the back of the box.",
      reason: null,
      resolutionNote: null,
      createdAt: "2026-08-12T09:30:00.000Z",
      resolvedAt: "2026-08-13T12:00:00.000Z",
    });
  });

  it("leaves resolvedAt null while the submission is pending", () => {
    const pending = { ...ROW, status: "pending", resolvedAt: null } as CardSubmissionRow;
    expect(toCardSubmissionStatus(pending).resolvedAt).toBeNull();
  });

  it("carries the reason and note through for a rejection", () => {
    const rejected = {
      ...ROW,
      status: "rejected",
      resolutionReason: "not_a_card",
      resolutionNote: "This is a Magic card.",
    } as CardSubmissionRow;
    const result = toCardSubmissionStatus(rejected);
    expect(result.reason).toBe("not_a_card");
    expect(result.resolutionNote).toBe("This is a Magic card.");
  });

  it("never exposes review-side bookkeeping", () => {
    const result = toCardSubmissionStatus(ROW) as Record<string, unknown>;
    expect(result.proposedDiff).toBeUndefined();
    expect(result.candidateCardId).toBeUndefined();
    expect(result.acceptedCardId).toBeUndefined();
    expect(result.userId).toBeUndefined();
  });
});

describe("toAdminCardSubmission", () => {
  it("maps a resolved submission to the review shape", () => {
    expect(toAdminCardSubmission(ROW)).toEqual({
      id: "sub-1",
      kind: "correction",
      status: "accepted",
      cardName: "Jinx",
      note: "Saw it on the back of the box.",
      reason: null,
      resolutionNote: null,
      resolvedAt: "2026-08-13T12:00:00.000Z",
    });
  });

  it("keeps resolvedAt null while the submission is pending", () => {
    expect(toAdminCardSubmission({ ...ROW, resolvedAt: null }).resolvedAt).toBeNull();
  });
});

const CARD = {
  name: "Jinx, Loose Cannon",
  types: ["unit"],
  superTypes: [],
  domains: ["fury"],
  energy: 3,
  power: null,
  might: 4,
  mightBonus: null,
  tags: [],
};

function side(overrides: Record<string, unknown> = {}) {
  return {
    id: "0198f000-0000-7000-8000-00000000000a",
    shortCode: "OGN-001",
    publicCode: null,
    setId: null,
    setName: null,
    rarity: "epic",
    finish: "normal",
    size: null,
    language: null,
    artVariant: null,
    printedName: null,
    printedYear: null,
    artist: "Fixed artist",
    isSigned: null,
    isOvernumbered: null,
    printedRulesText: null,
    printedEffectText: null,
    flavorText: null,
    markerSlugs: [],
    distributionChannelSlugs: [],
    imageUrl: null,
    otherSide: null,
    ...overrides,
  };
}

describe("presentPendingDetail", () => {
  it("tells uploads from links, drops other photo URLs and keeps the stored URL out", () => {
    const detail = presentPendingDetail({
      ...CARD,
      withdrawable: true,
      printings: [
        side({ imageUrl: "/media/submissions/0198f000-0000-7000-8000-00000000000a.jpg" }),
        side({ imageUrl: "https://example.test/card.png" }),
        side({ imageUrl: "http://example.test/card.png" }),
      ],
    });

    expect(detail.printings.map((printing) => printing.photo)).toEqual(["upload", "link", null]);
    expect(detail.printings[0]).not.toHaveProperty("imageUrl");
    expect(detail.card).not.toHaveProperty("withdrawable");
  });
});
