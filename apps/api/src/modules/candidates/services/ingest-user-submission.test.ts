import type { CardSubmissionInput } from "@openrift/shared/contracts/card-submissions";
import { describe, expect, it, vi } from "vitest";

import type { Transact } from "../../../deps.js";
import {
  buildUserSubmissionCard,
  inferSubmissionKind,
  ingestUserSubmission,
  submissionStamp,
} from "./ingest-user-submission.js";

const USER_ID = "11111111-2222-3333-4444-555555555555";
const STAMP = "20260702-0900";
const CARD_ID = "card-uuid";
const BASE_ID = "0199a000-0000-7000-8000-000000000001";
const PROMO_ID = "0199a000-0000-7000-8000-000000000002";
const PAIR_ID = "0199a000-0000-7000-8000-000000000003";
const OTHER_CARD_PRINTING_ID = "0199a000-0000-7000-8000-000000000004";
const OTHER_FACE_ID = "0199a000-0000-7000-8000-000000000005";
const FRENCH_FACE_ID = "0199a000-0000-7000-8000-000000000006";
const SAME_FACE_ID = "0199a000-0000-7000-8000-000000000007";
const OTHER_SET_FACE_ID = "0199a000-0000-7000-8000-000000000008";

function submission(overrides: Partial<CardSubmissionInput> = {}): CardSubmissionInput {
  return {
    slug: "ahri-alluring",
    card: {
      name: "Ahri, Alluring",
      types: ["unit"],
      super_types: ["champion"],
      domains: ["calm"],
      might: 4,
      energy: 5,
      power: 1,
      might_bonus: null,
      tags: ["Ahri"],
    },
    printings: [
      {
        public_code: "OGN-066/298",
        set_id: "ogn",
        set_name: "Origins",
        rarity: "rare",
        finish: "foil",
        language: "EN",
        printed_name: "Ahri, Alluring",
      },
    ],
    submissionNote: null,
    ...overrides,
  };
}

describe("submissionStamp", () => {
  it("gives two submissions in the same minute different card keys", () => {
    const now = new Date("2026-07-02T09:00:30Z");
    const first = submissionStamp(now);
    const second = submissionStamp(now);

    expect(first.startsWith("20260702-0900-")).toBe(true);
    expect(first).not.toBe(second);
  });
});

describe("buildUserSubmissionCard", () => {
  it("mints the card external_id as <slug>--<dateStamp>--<userId>", () => {
    const card = buildUserSubmissionCard(submission(), USER_ID, STAMP);
    expect(card.external_id).toBe(`ahri-alluring--${STAMP}--${USER_ID}`);
  });

  it("maps the contribution card fields and nulls the card-level rules/short_code", () => {
    const card = buildUserSubmissionCard(submission(), USER_ID, STAMP);
    expect(card).toMatchObject({
      name: "Ahri, Alluring",
      types: ["unit"],
      super_types: ["champion"],
      domains: ["calm"],
      might: 4,
      rules_text: null,
      effect_text: null,
      short_code: null,
    });
  });

  it.each([
    {
      name: "takes the prefix of public_code",
      input: submission(),
      publicCode: "OGN-066/298",
      shortCode: "OGN-066",
    },
    {
      name: "drops a promo or language suffix",
      input: submission({ printings: [{ public_code: "SGN-T07-P-SC" }] }),
      publicCode: "SGN-T07-P-SC",
      shortCode: "SGN-T07",
    },
  ])("derives printing short_code: $name", ({ input, publicCode, shortCode }) => {
    const card = buildUserSubmissionCard(input, USER_ID, STAMP);
    expect(card.printings[0]!.short_code).toBe(shortCode);
    expect(card.printings[0]!.public_code).toBe(publicCode);
  });

  it.each([
    {
      name: "a promo and its base printing that share the short code",
      printings: [{ public_code: "SGN-T07" }, { public_code: "SGN-T07-P" }],
    },
    {
      name: "printings that differ only by finish",
      printings: [
        { public_code: "OGN-066/298", finish: "foil" },
        { public_code: "OGN-066/298", finish: "normal" },
      ],
    },
    {
      name: "printings sharing a public code, finish and language by printing id",
      printings: [
        { public_code: "OGN-066/298", finish: "foil", printing_id: BASE_ID },
        { public_code: "OGN-066/298", finish: "foil", printing_id: PROMO_ID },
      ],
    },
  ])("keeps apart $name", ({ printings }) => {
    const card = buildUserSubmissionCard(submission({ printings }), USER_ID, STAMP);
    expect(card.printings).toHaveLength(2);
    expect(card.printings[0]!.external_id).not.toBe(card.printings[1]!.external_id);
  });

  it("namespaces each printing external_id by slug, stamp, user, finish and language", () => {
    const card = buildUserSubmissionCard(submission(), USER_ID, STAMP);
    expect(card.printings[0]!.external_id).toBe(
      `ahri-alluring:OGN-066--${STAMP}--${USER_ID}:foil:en`,
    );
  });

  it("falls back to normal finish and EN language in the external_id when omitted", () => {
    const card = buildUserSubmissionCard(
      submission({
        printings: [{ public_code: "OGN-001/298" }],
      }),
      USER_ID,
      STAMP,
    );
    expect(card.printings[0]!.external_id).toContain(":normal:en");
    expect(card.printings[0]!.finish).toBeNull();
    expect(card.printings[0]!.language).toBeNull();
  });

  it("uses the finish inferred from the rarity in the external_id", () => {
    const card = buildUserSubmissionCard(
      submission({ printings: [{ public_code: "OGN-066/298", rarity: "epic" }] }),
      USER_ID,
      STAMP,
    );
    expect(card.printings[0]!.external_id).toContain(":foil:en");
    expect(card.printings[0]!.finish).toBeNull();
  });

  it("carries the claimed printing id, null when none was sent", () => {
    const card = buildUserSubmissionCard(
      submission({
        printings: [
          { public_code: "OGN-066/298", printing_id: PROMO_ID },
          { public_code: "OGN-067/298" },
        ],
      }),
      USER_ID,
      STAMP,
    );
    expect(card.printings.map((printing) => printing.printing_id)).toEqual([PROMO_ID, null]);
  });
});

describe("inferSubmissionKind", () => {
  it("calls an unmatched submission a new card", () => {
    const card = buildUserSubmissionCard(submission(), USER_ID, STAMP);
    expect(inferSubmissionKind(card, false)).toBe("new_card");
  });

  it("calls a matched submission carrying card data a correction", () => {
    const card = buildUserSubmissionCard(submission(), USER_ID, STAMP);
    expect(inferSubmissionKind(card, true)).toBe("correction");
  });

  it("calls a matched, stats-free, image-carrying submission an image", () => {
    const card = buildUserSubmissionCard(
      submission({
        card: { name: "Ahri, Alluring" },
        printings: [
          {
            public_code: "OGN-066/298",
            set_id: "ogn",
            set_name: "Origins",
            image_url: "https://example.test/ahri.png",
            language: "EN",
          },
        ],
      }),
      USER_ID,
      STAMP,
    );
    expect(inferSubmissionKind(card, true)).toBe("image");
  });

  it("does not call it an image when only some printings carry one", () => {
    const card = buildUserSubmissionCard(
      submission({
        card: { name: "Ahri, Alluring" },
        printings: [
          { public_code: "OGN-066/298", image_url: "https://example.test/ahri.png" },
          { public_code: "OGN-067/298" },
        ],
      }),
      USER_ID,
      STAMP,
    );
    expect(inferSubmissionKind(card, true)).toBe("correction");
  });
});

describe("ingestUserSubmission printing links", () => {
  const imagePrinting = {
    public_code: "OGN-066/298",
    set_id: "ogn",
    set_name: "Origins",
    finish: "foil",
    language: "EN",
    image_url: "https://example.test/ahri.png",
  };

  // The payload below carries no markers, so the composite key alone lands on the base.
  const keyedPrintings = [
    {
      id: BASE_ID,
      cardId: CARD_ID,
      shortCode: "OGN-066",
      finish: "foil",
      markerSlugs: [],
      language: "EN",
    },
    {
      id: PROMO_ID,
      cardId: CARD_ID,
      shortCode: "OGN-066",
      finish: "foil",
      markerSlugs: ["promo"],
      language: "EN",
    },
  ];

  const sideCards = [
    { printingId: BASE_ID, cardId: CARD_ID },
    { printingId: PROMO_ID, cardId: CARD_ID },
    { printingId: PAIR_ID, cardId: "front-card-uuid" },
    { printingId: PAIR_ID, cardId: CARD_ID },
    { printingId: OTHER_CARD_PRINTING_ID, cardId: "other-card-uuid" },
  ];

  async function ingest(
    printing: Record<string, unknown>,
    cardName = "Ahri, Alluring",
    cardFields: Partial<CardSubmissionInput["card"]> = {},
  ) {
    const insertCandidatePrinting = vi.fn().mockResolvedValue(undefined);
    const insertSubmission = vi.fn().mockResolvedValue("submission-id");
    const liveSnapshot = vi.fn().mockResolvedValue({
      snapshot: { card: null, printings: new Map(), printingsById: new Map() },
      cardSlug: "ahri-alluring",
    });
    const repos = {
      ingest: {
        lockCardAndMetaSubmissions: vi.fn().mockResolvedValue(undefined),
        allCardNorms: vi.fn().mockResolvedValue([{ id: CARD_ID, normName: "ahrialluring" }]),
        allCardNameAliases: vi.fn().mockResolvedValue([]),
        allPrintingKeys: vi.fn().mockResolvedValue(keyedPrintings),
        allPrintingLinkOverrides: vi.fn().mockResolvedValue([]),
        printingSideCards: vi.fn(async (ids: string[]) =>
          sideCards.filter((side) => ids.includes(side.printingId)),
        ),
        facesByIds: vi.fn(async (ids: string[]) =>
          [
            { id: OTHER_FACE_ID, language: "EN", shortCode: "OGN-067", setSlug: "OGN" },
            { id: FRENCH_FACE_ID, language: "FR", shortCode: "OGN-067", setSlug: "OGN" },
            { id: SAME_FACE_ID, language: "EN", shortCode: "OGN-066", setSlug: "OGN" },
            { id: OTHER_SET_FACE_ID, language: "EN", shortCode: "SFD-067", setSlug: "SFD" },
          ].filter((face) => ids.includes(face.id)),
        ),
        insertCandidateCard: vi.fn().mockResolvedValue("new-cc-id"),
        insertCandidatePrinting,
      },
      cardSubmissions: {
        recentWindowByUser: vi.fn().mockResolvedValue({ count: 0, oldestAt: null }),
        hasAcceptedByUser: vi.fn().mockResolvedValue(false),
        liveSnapshot,
        insert: insertSubmission,
      },
    };
    const transact = ((fn: (r: unknown) => Promise<unknown>) => fn(repos)) as Transact;
    const card = buildUserSubmissionCard(
      submission({
        card: { name: cardName, ...cardFields },
        printings: [{ ...imagePrinting, ...printing }],
      }),
      USER_ID,
      STAMP,
    );
    const result = await ingestUserSubmission(transact, {
      userId: USER_ID,
      submissionNote: null,
      card,
      now: new Date("2026-07-02T09:00:00.000Z"),
    });
    const linked = insertCandidatePrinting.mock.calls.map(
      (call) => (call[0] as { printingId: string | null }).printingId,
    );
    return { result, linked, liveSnapshot, insertSubmission, insertCandidatePrinting };
  }

  it.each([
    { name: "the claimed promo, not the base printing sharing its key", printingId: PROMO_ID },
    { name: "a two-sided printing claimed from its back side's card", printingId: PAIR_ID },
  ])("links $name", async ({ printingId }) => {
    const { result, linked } = await ingest({ printing_id: printingId });
    expect(result.status).toBe("ok");
    expect(linked).toEqual([printingId]);
  });

  it.each([
    {
      name: "an image with its linked printing",
      printing: { printing_id: PROMO_ID },
      cardName: "Ahri, Alluring",
      cardFields: {},
      target: { kind: "image", cardSlug: "ahri-alluring", printingId: PROMO_ID },
    },
    {
      name: "a correction with the live card's slug",
      printing: {},
      cardName: "Ahri, Alluring",
      cardFields: { might: 4 },
      target: { kind: "correction", cardSlug: "ahri-alluring", printingId: BASE_ID },
    },
    {
      name: "a new card without a linked printing",
      printing: {},
      cardName: "Unknown Card",
      cardFields: {},
      target: { kind: "new_card", printingId: null },
    },
  ])(
    "returns $name as the admin alert's target",
    async ({ printing, cardName, cardFields, target }) => {
      const { result } = await ingest(printing, cardName, cardFields);
      expect(result).toMatchObject({ status: "ok", target });
    },
  );

  it("compares against the claimed printing when recording the diff", async () => {
    const { liveSnapshot } = await ingest({ printing_id: PROMO_ID });
    expect(liveSnapshot).toHaveBeenCalledWith(CARD_ID, {
      shortCodes: ["OGN-066"],
      printingIds: [PROMO_ID],
    });
  });

  it.each([
    { name: "belongs to another card", printingId: OTHER_CARD_PRINTING_ID },
    { name: "does not exist", printingId: "0199a000-0000-7000-8000-0000000000ff" },
  ])("ignores a claimed printing that $name", async ({ printingId }) => {
    const { result, linked } = await ingest({ printing_id: printingId });
    expect(result.status).toBe("ok");
    expect(linked).toEqual([BASE_ID]);
  });

  it("ignores a claimed printing when the card name matches no live card", async () => {
    const { result, linked } = await ingest({ printing_id: PROMO_ID }, "Unknown Card");
    expect(result.status).toBe("ok");
    expect(linked).toEqual([null]);
  });

  it("falls back to the composite key without a claimed printing", async () => {
    const { result, linked } = await ingest({});
    expect(result.status).toBe("ok");
    expect(linked).toEqual([BASE_ID]);
  });

  it("stores the named other side and stays off a printing that lacks it", async () => {
    const { result, linked, insertCandidatePrinting } = await ingest({
      other_face_id: OTHER_FACE_ID,
    });
    expect(result.status).toBe("ok");
    expect(linked).toEqual([null]);
    expect(insertCandidatePrinting).toHaveBeenCalledWith(
      expect.objectContaining({ otherFaceId: OTHER_FACE_ID }),
    );
  });

  it.each([
    { name: "does not exist", printing: { other_face_id: "0199a000-0000-7000-8000-0000000000ff" } },
    { name: "is in another language", printing: { other_face_id: FRENCH_FACE_ID } },
    { name: "is from another set", printing: { other_face_id: OTHER_SET_FACE_ID } },
    { name: "is the side being added", printing: { other_face_id: SAME_FACE_ID } },
    {
      name: "sits on a claimed printing",
      printing: { other_face_id: OTHER_FACE_ID, printing_id: PROMO_ID },
    },
  ])("refuses an other side that $name", async ({ printing }) => {
    const { result, insertCandidatePrinting } = await ingest(printing);
    expect(result.status).toBe("invalid");
    expect(insertCandidatePrinting).not.toHaveBeenCalled();
  });
});

describe("ingestUserSubmission duplicate printings", () => {
  it("refuses two printings that collapse onto one code, finish and language", async () => {
    const insertCandidateCard = vi.fn();
    const repos = {
      ingest: {
        lockCardAndMetaSubmissions: vi.fn().mockResolvedValue(undefined),
        insertCandidateCard,
      },
      cardSubmissions: {
        recentWindowByUser: vi.fn().mockResolvedValue({ count: 0, oldestAt: null }),
        hasAcceptedByUser: vi.fn().mockResolvedValue(false),
      },
    };
    const transact = ((fn: (r: unknown) => Promise<unknown>) => fn(repos)) as Transact;
    const card = buildUserSubmissionCard(
      submission({
        printings: [
          { public_code: "OGN-066/298", rarity: "epic" },
          { public_code: "OGN-066/298", rarity: "epic", finish: "foil" },
        ],
      }),
      USER_ID,
      STAMP,
    );

    const result = await ingestUserSubmission(transact, {
      userId: USER_ID,
      submissionNote: null,
      card,
      now: new Date("2026-07-02T09:00:00.000Z"),
    });

    expect(result).toEqual({
      status: "invalid",
      errors: ["printings: two printings have the same code, finish and language"],
    });
    expect(insertCandidateCard).not.toHaveBeenCalled();
  });
});

describe("ingestUserSubmission image edits", () => {
  const UPLOAD_URL = "/media/submissions/0198f000-0000-7000-8000-00000000000a.jpg";
  const QUAD = [
    { x: 10, y: 10 },
    { x: 590, y: 10 },
    { x: 590, y: 830 },
    { x: 10, y: 830 },
  ];

  async function ingestWithEdit(
    edit: { quad: typeof QUAD | null; rotation: 0 | 90 | 180 | 270 },
    owned: { url: string; width: number; height: number; quad: unknown; rotation: number }[],
  ) {
    const setEdit = vi.fn().mockResolvedValue(undefined);
    const ownedByUser = vi.fn().mockResolvedValue(owned);
    const repos = {
      ingest: {
        lockCardAndMetaSubmissions: vi.fn().mockResolvedValue(undefined),
        allCardNorms: vi.fn().mockResolvedValue([]),
        allCardNameAliases: vi.fn().mockResolvedValue([]),
        allPrintingKeys: vi.fn().mockResolvedValue([]),
        allPrintingLinkOverrides: vi.fn().mockResolvedValue([]),
        printingSideCards: vi.fn().mockResolvedValue([]),
        insertCandidateCard: vi.fn().mockResolvedValue("new-cc-id"),
        insertCandidatePrinting: vi.fn().mockResolvedValue(undefined),
      },
      cardSubmissions: {
        recentWindowByUser: vi.fn().mockResolvedValue({ count: 0, oldestAt: null }),
        hasAcceptedByUser: vi.fn().mockResolvedValue(false),
        liveSnapshot: vi.fn().mockResolvedValue({
          snapshot: { card: null, printings: new Map(), printingsById: new Map() },
          cardSlug: null,
        }),
        insert: vi.fn().mockResolvedValue("submission-id"),
      },
      submissionUploads: { ownedByUser, setEdit },
    };
    const transact = ((fn: (r: unknown) => Promise<unknown>) => fn(repos)) as Transact;
    const card = buildUserSubmissionCard(
      submission({
        printings: [
          {
            public_code: "OGN-066/298",
            rarity: "rare",
            image_url: UPLOAD_URL,
            image_edit: edit as never,
          },
        ],
      }),
      USER_ID,
      STAMP,
    );
    const result = await ingestUserSubmission(transact, {
      userId: USER_ID,
      submissionNote: null,
      card,
      now: new Date("2026-07-02T09:00:00.000Z"),
    });
    return { result, setEdit, ownedByUser };
  }

  it("stores corners and rotation on the submitter's own upload", async () => {
    const edit = { quad: QUAD, rotation: 90 as const };

    const { result, setEdit, ownedByUser } = await ingestWithEdit(edit, [
      { url: UPLOAD_URL, width: 600, height: 840, quad: null, rotation: 0 },
    ]);

    expect(result.status).toBe("ok");
    expect(ownedByUser).toHaveBeenCalledWith(USER_ID, [UPLOAD_URL]);
    expect(setEdit).toHaveBeenCalledWith(UPLOAD_URL, edit);
  });

  it("refuses an edit on a photo the submitter did not upload", async () => {
    const { result, setEdit } = await ingestWithEdit({ quad: null, rotation: 180 }, []);

    expect(result).toEqual({
      status: "invalid",
      errors: ["printings.OGN-066.image_edit: only your own uploaded photo can be edited"],
    });
    expect(setEdit).not.toHaveBeenCalled();
  });

  it("refuses corners outside the stored photo", async () => {
    const { result, setEdit } = await ingestWithEdit({ quad: QUAD, rotation: 0 }, [
      { url: UPLOAD_URL, width: 400, height: 560, quad: null, rotation: 0 },
    ]);

    expect(result).toEqual({
      status: "invalid",
      errors: ["printings.OGN-066.image_edit: the corners must lie inside the photo"],
    });
    expect(setEdit).not.toHaveBeenCalled();
  });

  it("refuses corners that would mirror the card", async () => {
    const mirrored = [QUAD[0]!, QUAD[3]!, QUAD[2]!, QUAD[1]!];

    const { result, setEdit } = await ingestWithEdit({ quad: mirrored, rotation: 0 }, [
      { url: UPLOAD_URL, width: 600, height: 840, quad: null, rotation: 0 },
    ]);

    expect(result).toEqual({
      status: "invalid",
      errors: ["printings.OGN-066.image_edit: the corners must outline the card"],
    });
    expect(setEdit).not.toHaveBeenCalled();
  });

  it("keeps the crop a pending submission was sent with", async () => {
    const { result, setEdit } = await ingestWithEdit({ quad: null, rotation: 180 }, [
      { url: UPLOAD_URL, width: 600, height: 840, quad: QUAD, rotation: 0 },
    ]);

    expect(result.status).toBe("invalid");
    expect(setEdit).not.toHaveBeenCalled();
  });
});
