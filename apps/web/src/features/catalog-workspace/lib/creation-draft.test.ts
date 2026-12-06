import type { DeskPrintingRow } from "@openrift/shared/contracts/admin/printing-desk";
import type { CandidatePrintingResponse } from "@openrift/shared/types/api/admin";
import { describe, expect, it } from "vitest";

import { makeAdminPrinting, makeCandidatePrinting } from "@/test/factories";

import type { CreationDraft, DraftFace, DuplicateProbe, ExistingDraftFace } from "./creation-draft";
import {
  draftFromBasePrinting,
  draftFromCandidatePrinting,
  draftFromDeskPrinting,
  duplicateProbeFromAdminPrinting,
  duplicateProbeFromDeskRow,
  duplicateSource,
  emptyFaceFields,
  existingFacesFromDeskRows,
  faceImages,
  findDuplicateCandidates,
  matchingExistingFace,
  newFaceFrom,
  plannedImageUploads,
  printingFollowUpFields,
  toAcceptInput,
  toDeskCreateInput,
  updateFace,
  validateDraft,
} from "./creation-draft";

const CARD = { id: "card-ahri", slug: "ahri-alluring", name: "Ahri, Alluring" };

function deskRow(overrides: Partial<DeskPrintingRow> = {}): DeskPrintingRow {
  return {
    printingId: "p-1",
    slug: "ogn-066",
    cardId: CARD.id,
    cardSlug: CARD.slug,
    cardName: CARD.name,
    cardType: "unit",
    setId: "set-uuid",
    setName: "Origins",
    setSlug: "OGN",
    shortCode: "OGN-066",
    publicCode: "OGN-066/298",
    rarity: "rare",
    finish: "normal",
    language: "EN",
    size: "standard",
    artist: "Kudos",
    markerSlugs: [],
    distributionChannelSlugs: [],
    announcedAt: null,
    releasedAt: null,
    releasePrecision: null,
    setReleasedAt: null,
    setReleasePrecision: null,
    comment: null,
    flavorText: null,
    imageCount: 1,
    faceId: "face-1",
    side: 1,
    pairedSide: null,
    sharedWith: [],
    activeImageFileId: null,
    activeImageUrl: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    canEdit: true,
    ...overrides,
  };
}

function promoDraft(overrides: Partial<CreationDraft> = {}): CreationDraft {
  const draft = draftFromBasePrinting(CARD, deskRow(), {
    language: "FR",
    finish: "normal",
    size: "standard",
  });
  const face = draft.faces[0] as DraftFace;
  return {
    ...draft,
    faces: [{ ...face, fields: { ...face.fields, shortCode: "OGN-066p", finish: "foil" } }],
    printing: { ...draft.printing, distributionChannelSlugs: ["regional", "organized-play"] },
    ...overrides,
  };
}

function probe(overrides: Partial<DuplicateProbe> = {}): DuplicateProbe {
  return {
    printingId: "existing",
    cardId: CARD.id,
    side: 1,
    shortCode: "OGN-066p",
    publicCode: "OGN-066p",
    language: "ZH",
    finish: "foil",
    size: "standard",
    markerSlugs: [],
    distributionChannelSlugs: ["organized-play", "regional"],
    pairedFaceId: null,
    ...overrides,
  };
}

type NewFace = Extract<DraftFace, { mode: "new" }>;

function newBackFace(overrides: Partial<NewFace> = {}): NewFace {
  return {
    mode: "new",
    fields: emptyFaceFields({
      shortCode: " OGN-066b ",
      setId: "set-uuid",
      setSlug: "OGN",
      setName: "Origins",
      language: "DE",
      finish: "foil",
      rarity: "rare",
      artist: "Kudos",
    }),
    images: [],
    card: { id: "card-gold", slug: "gold", name: "Gold" },
    ...overrides,
  };
}

function file(name: string): File {
  return new File(["x"], name, { type: "image/png" });
}

describe("findDuplicateCandidates", () => {
  it("flags a printing with the same stem and channels in another language", () => {
    const hits = findDuplicateCandidates(promoDraft(), [probe()]);

    expect(hits).toEqual([
      expect.objectContaining({ printingId: "existing", kind: "other-language", identical: false }),
    ]);
  });

  it("marks a same-language match with the same identity as identical", () => {
    const hits = findDuplicateCandidates(promoDraft(), [probe({ language: "FR" })]);

    expect(hits).toEqual([expect.objectContaining({ kind: "same-language", identical: true })]);
  });

  it("is not identical when the back differs from the existing printing's", () => {
    const draft = promoDraft();
    const [back] = existingFacesFromDeskRows([deskRow({ faceId: "face-gold" })]);
    const withBack = { ...draft, faces: [...draft.faces, back as DraftFace] };

    expect(findDuplicateCandidates(withBack, [probe({ language: "FR" })])).toEqual([
      expect.objectContaining({ identical: false }),
    ]);
    expect(
      findDuplicateCandidates(withBack, [probe({ language: "FR", pairedFaceId: "face-gold" })]),
    ).toEqual([expect.objectContaining({ identical: true })]);
    expect(
      findDuplicateCandidates({ ...draft, faces: [...draft.faces, newBackFace()] }, [
        probe({ language: "FR", pairedFaceId: "face-gold" }),
      ]),
    ).toEqual([expect.objectContaining({ identical: false })]);
  });

  it("counts a new back face as the existing face the server would reuse", () => {
    const draft = promoDraft();
    const [gold] = existingFacesFromDeskRows([
      deskRow({
        faceId: "face-gold",
        cardSlug: "gold",
        shortCode: "OGN-066b",
        language: "FR",
        finish: "foil",
      }),
    ]);
    const hits = findDuplicateCandidates(
      { ...draft, faces: [...draft.faces, newBackFace()] },
      [probe({ language: "FR", pairedFaceId: "face-gold" })],
      [gold as ExistingDraftFace],
    );

    expect(hits).toEqual([expect.objectContaining({ identical: true })]);
  });

  it("matches on the code stem, so a different suffix still hits", () => {
    const hits = findDuplicateCandidates(promoDraft(), [
      probe({ shortCode: "OGN-066", publicCode: "OGN-066/298", language: "FR" }),
    ]);

    expect(hits).toEqual([expect.objectContaining({ kind: "same-language", identical: false })]);
  });

  it("lists same-language hits before other languages", () => {
    const hits = findDuplicateCandidates(promoDraft(), [
      probe({ printingId: "zh" }),
      probe({ printingId: "fr", language: "FR", finish: "normal" }),
    ]);

    expect(hits.map((hit) => hit.printingId)).toEqual(["fr", "zh"]);
  });

  it("misses a printing on different channels", () => {
    expect(
      findDuplicateCandidates(promoDraft(), [probe({ distributionChannelSlugs: ["store-event"] })]),
    ).toEqual([]);
  });

  it("flags an identical printing on other channels, which would conflict", () => {
    const hits = findDuplicateCandidates(promoDraft(), [
      probe({ language: "FR", distributionChannelSlugs: ["store-event"] }),
    ]);

    expect(hits).toEqual([expect.objectContaining({ kind: "same-language", identical: true })]);
  });

  it("misses a printing with a different stem", () => {
    expect(findDuplicateCandidates(promoDraft(), [probe({ shortCode: "OGN-067p" })])).toEqual([]);
  });

  it("matches two printings without channels", () => {
    const draft = promoDraft();
    const hits = findDuplicateCandidates(
      { ...draft, printing: { ...draft.printing, distributionChannelSlugs: [] } },
      [probe({ distributionChannelSlugs: [] })],
    );

    expect(hits).toHaveLength(1);
  });

  it("ignores other cards and second sides", () => {
    expect(
      findDuplicateCandidates(promoDraft(), [probe({ cardId: "other" }), probe({ side: 2 })]),
    ).toEqual([]);
  });

  it("returns nothing for a code that is not announced yet", () => {
    const draft = promoDraft();
    const face = draft.faces[0] as DraftFace;
    const tba: CreationDraft = {
      ...draft,
      faces: [{ ...face, fields: { ...face.fields, codeTba: true } }],
    };

    expect(findDuplicateCandidates(tba, [probe()])).toEqual([]);
  });

  it("returns nothing for a new card", () => {
    const draft = promoDraft({ card: { mode: "new", slug: "x", name: "X", summary: "" } });

    expect(findDuplicateCandidates(draft, [probe()])).toEqual([]);
  });

  it("reads desk rows and admin printings alike", () => {
    expect(duplicateProbeFromDeskRow(deskRow())).toMatchObject({
      printingId: "p-1",
      cardId: CARD.id,
      side: 1,
    });
    const admin = makeAdminPrinting({ id: "a-1", cardId: CARD.id, side: 2 });

    expect(duplicateProbeFromAdminPrinting(admin)).toMatchObject({ printingId: "a-1", side: 2 });
  });
});

describe("draftFromBasePrinting", () => {
  it("copies the base face without code or markers and takes the chosen language", () => {
    const draft = draftFromBasePrinting(CARD, deskRow({ markerSlugs: ["promo"] }), {
      language: "FR",
      finish: "normal",
      size: "standard",
    });

    expect(draft.basePrintingId).toBe("p-1");
    expect(draft.faces[0]?.fields).toMatchObject({
      shortCode: "",
      markerSlugs: [],
      language: "FR",
      setId: "set-uuid",
      artist: "Kudos",
    });
  });

  it("starts empty when the card has nothing to copy from", () => {
    const draft = draftFromBasePrinting(CARD, undefined, {
      language: "EN",
      finish: "normal",
      size: "standard",
    });

    expect(draft.basePrintingId).toBeUndefined();
    expect(draft.faces[0]?.fields.setId).toBe("");
    expect(draft.printing.size).toBe("standard");
  });

  it("takes a prefilled finish over the base face's finish", () => {
    const draft = draftFromBasePrinting(
      CARD,
      deskRow({ finish: "normal" }),
      { language: "FR", finish: "normal", size: "standard" },
      { finish: "foil" },
    );

    expect(draft.faces[0]?.fields).toMatchObject({ language: "FR", finish: "foil" });
  });
});

describe("draftFromDeskPrinting", () => {
  it("picks the printing's faces and copies its printing fields", () => {
    const printing = deskRow({
      distributionChannelSlugs: ["regional"],
      comment: "One per player.",
      pairedSide: {
        faceId: "face-gold",
        cardName: "Gold",
        cardSlug: "gold",
        setId: "set-uuid",
        setName: "Origins",
        shortCode: "OGN-T01",
        publicCode: "OGN-T01",
        rarity: "common",
        finish: "normal",
        language: "EN",
        artist: "Kudos",
        markerSlugs: [],
        sharedWith: [],
      },
    });
    const draft = draftFromDeskPrinting(CARD, printing);

    expect(draft.faces.map((face) => face.mode === "existing" && face.faceId)).toEqual([
      "face-1",
      "face-gold",
    ]);
    expect(draft.printing).toMatchObject({
      distributionChannelSlugs: ["regional"],
      comment: "One per player.",
    });
  });

  it("sends the source as the printing to duplicate from", () => {
    const draft = draftFromDeskPrinting(CARD, deskRow({ printingId: "p-source" }));
    expect(toDeskCreateInput(draft).duplicateFrom).toBe("p-source");
  });

  it("leaves a plain create without a duplicate source", () => {
    const draft = draftFromBasePrinting(CARD, deskRow(), {
      language: "EN",
      finish: "normal",
      size: "standard",
    });
    expect(toDeskCreateInput(draft).duplicateFrom).toBeUndefined();
  });
});

describe("existingFacesFromDeskRows", () => {
  it("lists each face once, second faces included", () => {
    const gold = {
      faceId: "face-gold",
      cardName: "Gold",
      cardSlug: "gold",
      setId: "set-uuid",
      setName: "Origins",
      shortCode: "OGN-T01",
      publicCode: "OGN-T01",
      rarity: "common",
      finish: "normal",
      language: "EN",
      artist: "Kudos",
      markerSlugs: [],
      sharedWith: [],
    };
    const faces = existingFacesFromDeskRows([
      deskRow({ printingId: "a", pairedSide: gold }),
      deskRow({ printingId: "b", pairedSide: gold }),
    ]);

    expect(faces.map((face) => face.mode === "existing" && face.faceId)).toEqual([
      "face-1",
      "face-gold",
    ]);
  });

  it("builds a face from its own printing when a pair printing lists it first", () => {
    const own = {
      faceId: "face-1",
      cardName: CARD.name,
      cardSlug: CARD.slug,
      setId: "set-uuid",
      setName: "Origins",
      shortCode: "OGN-066",
      publicCode: "OGN-066/298",
      rarity: "rare",
      finish: "normal",
      language: "EN",
      artist: "Kudos",
      markerSlugs: [],
      sharedWith: [],
    };
    const faces = existingFacesFromDeskRows([
      deskRow({ printingId: "pair", faceId: "face-gold", cardSlug: "gold", pairedSide: own }),
      deskRow({ printingId: "own" }),
    ]);

    expect(
      faces.find((face) => face.mode === "existing" && face.faceId === "face-1"),
    ).toMatchObject({ printingId: "own", fields: { setSlug: "OGN" } });
  });
});

describe("newFaceFrom", () => {
  it("starts an editable face from an existing face's fields without its images", () => {
    const [existing] = existingFacesFromDeskRows([deskRow({ activeImageUrl: "https://img/a" })]);
    const face = newFaceFrom((existing as DraftFace).fields);

    expect(face).toMatchObject({ mode: "new", images: [] });
    expect(face.fields.shortCode).toBe("OGN-066");
  });
});

describe("matchingExistingFace", () => {
  const [existing] = existingFacesFromDeskRows([
    deskRow({ shortCode: "OGN-066", finish: "foil", markerSlugs: ["promo", "prerelease"] }),
  ]);
  const fields = emptyFaceFields({
    shortCode: " OGN-066 ",
    language: "EN",
    finish: "foil",
    markerSlugs: ["prerelease", "promo"],
  });

  it("finds the face with the same code, finish, language and markers in any order", () => {
    expect(matchingExistingFace(fields, [existing as DraftFace & { mode: "existing" }])).toBe(
      existing,
    );
  });

  it("ignores a face that differs in finish, language or markers, and a TBA code", () => {
    const faces = [existing as DraftFace & { mode: "existing" }];
    expect(matchingExistingFace({ ...fields, finish: "normal" }, faces)).toBeUndefined();
    expect(matchingExistingFace({ ...fields, language: "FR" }, faces)).toBeUndefined();
    expect(matchingExistingFace({ ...fields, markerSlugs: ["promo"] }, faces)).toBeUndefined();
    expect(matchingExistingFace({ ...fields, codeTba: true }, faces)).toBeUndefined();
  });
});

describe("validateDraft", () => {
  it("accepts a filled promo draft", () => {
    expect(validateDraft(promoDraft())).toEqual([]);
  });

  it("asks for the card and the code", () => {
    const draft = promoDraft({ card: null });
    const face = draft.faces[0] as DraftFace;
    const issues = validateDraft({
      ...draft,
      faces: [{ ...face, fields: { ...face.fields, shortCode: " " } }],
    });

    expect(issues.map((issue) => issue.path)).toEqual(["card", "faces.0.shortCode"]);
  });

  it("does not need a code that is not announced yet", () => {
    const draft = promoDraft();
    const face = draft.faces[0] as DraftFace;

    expect(
      validateDraft({
        ...draft,
        faces: [{ ...face, fields: { ...face.fields, shortCode: "", codeTba: true } }],
      }),
    ).toEqual([]);
  });

  it("accepts a filled new second face", () => {
    const draft = promoDraft();

    expect(validateDraft({ ...draft, faces: [...draft.faces, newBackFace()] })).toEqual([]);
  });

  it("asks a new second face for its set, code, rarity and artist but not its language", () => {
    const draft = promoDraft();
    const issues = validateDraft({
      ...draft,
      faces: [
        ...draft.faces,
        { mode: "new", fields: emptyFaceFields({ finish: "foil" }), images: [] },
      ],
    });

    expect(issues.map((issue) => issue.path)).toEqual([
      "faces.1.set",
      "faces.1.shortCode",
      "faces.1.rarity",
      "faces.1.artist",
    ]);
  });

  it("rejects an existing back face in another language", () => {
    const [back] = existingFacesFromDeskRows([deskRow({ faceId: "face-zh", language: "ZH" })]);
    const draft = promoDraft();

    expect(
      validateDraft({ ...draft, faces: [...draft.faces, back as DraftFace] }).map(
        (issue) => issue.message,
      ),
    ).toEqual(["Pick a back face in the front face's language."]);
  });

  it("rejects the same face twice and a first face from another card", () => {
    const [face] = existingFacesFromDeskRows([deskRow({ cardSlug: "other" })]);
    const issues = validateDraft({
      ...promoDraft(),
      faces: [face as DraftFace, face as DraftFace],
    });

    expect(issues.map((issue) => issue.path)).toEqual(["faces.1", "faces.0"]);
  });

  it("needs the artist without a base printing", () => {
    const draft = promoDraft({ basePrintingId: undefined });
    const face = draft.faces[0] as DraftFace;

    expect(
      validateDraft({ ...draft, faces: [{ ...face, fields: { ...face.fields, artist: "" } }] }),
    ).toEqual([{ path: "faces.0.artist", message: "Enter the artist." }]);
  });

  it("refuses a new card on the desk", () => {
    expect(
      validateDraft(promoDraft({ card: { mode: "new", slug: "x", name: "X", summary: "" } })),
    ).toEqual([{ path: "card", message: "The printing desk adds printings to existing cards." }]);
  });
});

describe("toDeskCreateInput", () => {
  it("maps a new face onto the desk create input", () => {
    const draft = promoDraft();
    const input = toDeskCreateInput({
      ...draft,
      printing: {
        ...draft.printing,
        announcedAt: "2026-10-18",
        releasedAt: "2026-11-20",
        releasePrecision: "month",
        comment: "  One per player. ",
      },
    });

    expect(input).toEqual({
      cardId: CARD.id,
      setId: "set-uuid",
      distributionChannelSlugs: ["regional", "organized-play"],
      markerSlugs: [],
      codeTba: false,
      shortCode: "OGN-066p",
      finish: "foil",
      language: "FR",
      size: "standard",
      artist: "Kudos",
      announcedAt: "2026-10-18",
      releasedAt: "2026-11-01",
      releasePrecision: "month",
      comment: "One per player.",
      basePrintingId: "p-1",
      pairedSide: undefined,
    });
  });

  it("drops the code when it is not announced and clears an empty note", () => {
    const draft = promoDraft();
    const face = draft.faces[0] as DraftFace;
    const input = toDeskCreateInput({
      ...draft,
      faces: [{ ...face, fields: { ...face.fields, codeTba: true, artist: " " } }],
    });

    expect(input).toMatchObject({ codeTba: true, shortCode: undefined, artist: undefined });
    expect(input.comment).toBeNull();
    expect(input.releasedAt).toBeNull();
    expect(input.releasePrecision).toBeNull();
  });

  it("copies from an existing first face and sends the second face by id", () => {
    const [first] = existingFacesFromDeskRows([deskRow({ printingId: "p-base" })]);
    const [second] = existingFacesFromDeskRows([
      deskRow({ printingId: "p-gold", faceId: "face-gold", cardSlug: "gold" }),
    ]);
    const input = toDeskCreateInput({
      ...promoDraft(),
      faces: [first as DraftFace, second as DraftFace],
    });

    expect(input).toMatchObject({
      shortCode: "OGN-066",
      basePrintingId: "p-base",
      pairedSide: { faceId: "face-gold" },
    });
  });

  it("sends a new second face with its own card, set slug and the front's language", () => {
    const draft = promoDraft();
    const input = toDeskCreateInput({ ...draft, faces: [...draft.faces, newBackFace()] });

    expect(input.pairedSide).toEqual({
      cardId: "card-gold",
      printingFields: {
        shortCode: "OGN-066b",
        publicCode: "OGN-066b",
        artist: "Kudos",
        rarity: "rare",
        markerSlugs: [],
        isSigned: false,
        isOvernumbered: false,
        setId: "OGN",
        setName: "Origins",
        finish: "foil",
        language: "FR",
      },
    });
  });

  it("puts a new second face without its own card on the printing's card", () => {
    const draft = promoDraft();
    const input = toDeskCreateInput({
      ...draft,
      faces: [...draft.faces, newBackFace({ card: undefined })],
    });

    expect(input.pairedSide).toMatchObject({ cardId: CARD.id });
  });

  it("throws without an existing card", () => {
    expect(() => toDeskCreateInput(promoDraft({ card: null }))).toThrow();
  });

  it("sends the picked rarity only when the draft asks for one", () => {
    const draft = promoDraft();
    const face = draft.faces[0] as DraftFace;
    const withRarity = {
      ...draft,
      faces: [{ ...face, fields: { ...face.fields, rarity: "epic" } }],
    };

    expect(toDeskCreateInput(withRarity)).not.toHaveProperty("rarity");
    expect(toDeskCreateInput({ ...withRarity, pickRarity: true })).toMatchObject({
      rarity: "epic",
    });
  });

  it("requires a rarity when the draft asks for one", () => {
    const draft = promoDraft();
    const face = draft.faces[0] as DraftFace;
    const issues = validateDraft({
      ...draft,
      pickRarity: true,
      faces: [{ ...face, fields: { ...face.fields, rarity: "" } }],
    });

    expect(issues).toContainEqual({ path: "faces.0.rarity", message: "Pick a rarity." });
  });
});

describe("toAcceptInput", () => {
  const candidate = makeCandidatePrinting({
    id: "cand-1",
    shortCode: "OGN-066p",
    publicCode: "OGN-066p",
    setId: "OGN",
    rarity: "rare",
    finish: "foil",
    language: "FR",
    distributionChannelSlugs: ["regional"],
    imageUrl: "https://img.example/ahri.png",
  });

  it("maps a candidate draft onto the accept input with its source image", () => {
    const draft = draftFromCandidatePrinting(
      { mode: "existing", ...CARD },
      candidate,
      "Provider A",
      {},
      true,
    );

    expect(toAcceptInput(draft)).toEqual({
      cardId: CARD.id,
      sides: [
        {
          candidatePrintingIds: ["cand-1"],
          printingFields: expect.objectContaining({
            shortCode: "OGN-066p",
            publicCode: "OGN-066p",
            setId: "OGN",
            rarity: "rare",
            finish: "foil",
            size: "standard",
            language: "FR",
            distributionChannelSlugs: ["regional"],
            imageUrl: "https://img.example/ahri.png",
          }),
        },
      ],
    });
  });

  it("pairs the draft with the other side a contributor named", () => {
    const draft = draftFromCandidatePrinting(
      { mode: "existing", ...CARD },
      {
        ...candidate,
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
      },
      "Provider A",
      {},
      true,
    );

    expect(draft.faces[1]).toMatchObject({ mode: "existing", faceId: "face-buff" });
    expect(validateDraft(draft)).toEqual([]);
    expect(toAcceptInput(draft).sides[1]).toEqual({ faceId: "face-buff" });
  });

  it("builds a side the contributor described as a new back face on its own card", () => {
    const draft = draftFromCandidatePrinting(
      { mode: "existing", ...CARD },
      {
        ...candidate,
        pairedSide: {
          candidatePrintingId: "cand-glory",
          faceId: null,
          cardId: "card-glory",
          cardName: "Glory",
          cardSlug: "glory",
          publicCode: "OGN-T07",
          imageUrl: "https://img.example/glory.png",
          printedRulesText: "Shine.",
          artist: "Some Artist",
          rarity: null,
          printedName: "Gloire",
          printedEffectText: "Draw a card.",
          flavorText: "Bright.",
          artVariant: "altart",
          isSigned: true,
          isOvernumbered: false,
          markerSlugs: ["promo"],
          printedYear: 2025,
        },
      },
      "Provider A",
      {},
      true,
    );

    expect(draft.faces[1]).toMatchObject({
      mode: "new",
      card: { id: "card-glory", slug: "glory" },
      fields: {
        shortCode: "OGN-T07",
        artist: "Some Artist",
        printedRulesText: "Shine.",
        printedName: "Gloire",
        printedEffectText: "Draw a card.",
        flavorText: "Bright.",
        artVariant: "altart",
        isSigned: true,
        markerSlugs: ["promo"],
        printedYear: 2025,
      },
    });
    expect(toAcceptInput(draft).sides[1]).toEqual({
      cardId: "card-glory",
      candidatePrintingIds: ["cand-glory"],
      printingFields: expect.objectContaining({
        shortCode: "OGN-T07",
        imageUrl: "https://img.example/glory.png",
      }),
    });
  });

  it("fills a missing finish from the candidate's rarity", () => {
    const draft = draftFromCandidatePrinting(
      { mode: "existing", ...CARD },
      { ...candidate, finish: null, rarity: "uncommon" },
      "Provider A",
      {},
      true,
    );

    expect((draft.faces[0] as DraftFace).fields.finish).toBe("normal");
    expect(validateDraft(draft)).toEqual([]);
  });

  it("asks for a rarity before accepting a candidate", () => {
    const draft = draftFromCandidatePrinting(
      { mode: "existing", ...CARD },
      { ...candidate, rarity: null },
      "Provider A",
      {},
      true,
    );

    expect(validateDraft(draft).map((issue) => issue.path)).toEqual(["faces.0.rarity"]);
  });

  it("offers a scan from a source that is not a favorite without attaching it", () => {
    const draft = draftFromCandidatePrinting(
      { mode: "existing", ...CARD },
      candidate,
      "Provider B",
      {},
      false,
    );

    expect(faceImages(draft.faces[0])).toEqual([
      expect.objectContaining({ kind: "source", attached: false }),
    ]);
    expect(toAcceptInput(draft).sides[0].printingFields).not.toHaveProperty("imageUrl");
    expect(plannedImageUploads(draft)).toEqual([]);
  });

  it("sends an offered scan once the admin attaches it", () => {
    const draft = draftFromCandidatePrinting(
      { mode: "existing", ...CARD },
      candidate,
      "Provider B",
      {},
      false,
    );
    const face = draft.faces[0] as NewFace;
    const attached = updateFace(draft, 0, {
      ...face,
      images: face.images.map((image) =>
        image.kind === "source" ? { ...image, attached: true } : image,
      ),
    });

    expect(toAcceptInput(attached).sides[0].printingFields.imageUrl).toBe(
      "https://img.example/ahri.png",
    );
  });

  it("takes the id of a card created in the same step and the second face", () => {
    const draft = draftFromCandidatePrinting(
      { mode: "new", slug: "ahri", name: "Ahri", summary: "" },
      candidate,
      "Provider A",
      {},
      true,
    );
    const [second] = existingFacesFromDeskRows([deskRow({ faceId: "face-gold" })]);
    const input = toAcceptInput(
      { ...draft, faces: [...draft.faces, second as DraftFace] },
      "new-id",
    );

    expect(input.cardId).toBe("new-id");
    expect(input.sides[1]).toEqual({ faceId: "face-gold" });
  });

  it("puts a new second face on the card created in the same step", () => {
    const draft = draftFromCandidatePrinting(
      { mode: "new", slug: "ahri", name: "Ahri", summary: "" },
      candidate,
      "Provider A",
      {},
      true,
    );
    const input = toAcceptInput(
      { ...draft, faces: [...draft.faces, newBackFace({ card: undefined })] },
      "new-id",
    );

    expect(input.sides[1]).toMatchObject({
      cardId: "new-id",
      printingFields: { shortCode: "OGN-066b", language: candidate.language },
      candidatePrintingIds: [],
    });
  });

  it("throws for a new card without an id", () => {
    const draft = draftFromCandidatePrinting(
      { mode: "new", slug: "ahri", name: "Ahri", summary: "" },
      candidate,
      "Provider A",
      {},
      true,
    );

    expect(() => toAcceptInput(draft)).toThrow();
  });

  const acceptFields = (
    overrides: Partial<CandidatePrintingResponse>,
    setReleaseYears: Record<string, number>,
  ) =>
    toAcceptInput(
      draftFromCandidatePrinting(
        { mode: "existing", ...CARD },
        { ...candidate, ...overrides },
        "Provider A",
        setReleaseYears,
        true,
      ),
    ).sides[0].printingFields;

  it("sends the source's printed year and overnumbered flag", () => {
    const fields = acceptFields({ printedYear: 2024, isOvernumbered: true }, { "OGN|FR": 2026 });

    expect(fields.printedYear).toBe(2024);
    expect(fields.isOvernumbered).toBe(true);
  });

  it("falls back to the set's release year in the printing's language", () => {
    const fields = acceptFields({ printedYear: null }, { OGN: 2025, "OGN|FR": 2026 });

    expect(fields.printedYear).toBe(2026);
  });

  it("falls back to the set's earliest release when the language has none", () => {
    const fields = acceptFields({ printedYear: null }, { OGN: 2025, "OGN|EN": 2025 });

    expect(fields.printedYear).toBe(2025);
  });

  it("leaves the printed year out and sends not overnumbered without data", () => {
    const fields = acceptFields({ printedYear: null, isOvernumbered: null }, {});

    expect(fields).not.toHaveProperty("printedYear");
    expect(fields.isOvernumbered).toBe(false);
  });
});

describe("printingFollowUpFields", () => {
  it("is null when there is nothing the accept path leaves out", () => {
    expect(printingFollowUpFields(promoDraft())).toBeNull();
  });

  it("returns the dates and the note", () => {
    const draft = promoDraft();

    expect(
      printingFollowUpFields({
        ...draft,
        printing: { ...draft.printing, releasedAt: "2026-11-20", releasePrecision: "year" },
      }),
    ).toEqual({
      announcedAt: null,
      releasedAt: "2026-01-01",
      releasePrecision: "year",
      comment: null,
    });
  });
});

describe("plannedImageUploads", () => {
  it("makes the first file on each new face its main image and maps faces to front and back", () => {
    const draft = promoDraft();
    const face = draft.faces[0] as NewFace;
    const plan = plannedImageUploads({
      ...draft,
      faces: [
        {
          ...face,
          images: [
            { kind: "file", key: "a", file: file("a.png") },
            { kind: "file", key: "b", file: file("b.png") },
          ],
        },
        newBackFace({ images: [{ kind: "file", key: "c", file: file("c.png") }] }),
      ],
    });

    expect(plan.map(({ face: side, mode, image }) => [side, mode, image.key])).toEqual([
      ["front", "main", "a"],
      ["front", "additional", "b"],
      ["back", "main", "c"],
    ]);
  });

  it("plans nothing for existing faces", () => {
    const [first] = existingFacesFromDeskRows([deskRow({ printingId: "p-base" })]);
    const [second] = existingFacesFromDeskRows([deskRow({ faceId: "face-gold" })]);

    expect(
      plannedImageUploads({ ...promoDraft(), faces: [first as DraftFace, second as DraftFace] }),
    ).toEqual([]);
  });

  it("leaves the first source scan to the accept call", () => {
    const candidate = makeCandidatePrinting({ id: "c", imageUrl: "https://img.example/x.png" });
    const draft = draftFromCandidatePrinting(
      { mode: "existing", ...CARD },
      candidate,
      "Provider A",
      {},
      true,
    );
    const face = draft.faces[0] as NewFace;
    const plan = plannedImageUploads({
      ...draft,
      faces: [
        { ...face, images: [...face.images, { kind: "file", key: "f", file: file("f.png") }] },
      ],
    });

    expect(plan.map(({ mode, image }) => [mode, image.key])).toEqual([["additional", "f"]]);
  });
});

describe("duplicateSource", () => {
  it("picks the printing's first side", () => {
    const rows = [
      deskRow({ printingId: "p-1", side: 2, faceId: "back" }),
      deskRow({ printingId: "p-1", side: 1, faceId: "front" }),
      deskRow({ printingId: "p-2" }),
    ];
    expect(duplicateSource(rows, "p-1")?.faceId).toBe("front");
  });

  it("returns null without an id or for a printing the card does not have", () => {
    expect(duplicateSource([deskRow()], undefined)).toBeNull();
    expect(duplicateSource([deskRow()], "p-missing")).toBeNull();
  });
});
