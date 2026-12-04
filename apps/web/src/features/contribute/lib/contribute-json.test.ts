import { cardSubmissionSchema } from "@openrift/shared/contracts/card-submissions";
import { describe, expect, it } from "vitest";

import { stubCard, stubPrinting } from "@/test/factories";

import type { ContributeFormState } from "./contribute-json";
import {
  buildContributionJson,
  buildImagePatchState,
  buildSubmissionPayload,
  emptyFormState,
  prefillFromCatalogCard,
  validateContribution,
} from "./contribute-json";

const STAMP = "20260501-1200";
const PROMO_PRINTING_ID = "0199a000-0000-7000-8000-000000000002";
const PROMO_MARKER = { id: "promo", slug: "promo", label: "Promo", description: null };

function promoImageState(imageUrl = "https://example.com/rad-132.png"): ContributeFormState {
  return buildImagePatchState({
    cardName: "Heimerdinger, Inventor",
    cardSlug: "heimerdinger-inventor",
    printing: stubPrinting({
      printingId: PROMO_PRINTING_ID,
      publicCode: "RAD-132/221",
      finish: "foil",
      language: "EN",
      markers: [PROMO_MARKER],
    }),
    setSlug: "rad",
    setName: "Radiant",
    imageUrl,
  });
}

function fullState(): ContributeFormState {
  return {
    slug: "ahri-alluring",
    card: {
      name: "Ahri, Alluring",
      types: ["unit"],
      superTypes: ["champion"],
      domains: ["calm"],
      might: 4,
      energy: 5,
      power: 1,
      mightBonus: null,
      tags: ["Ahri", "Ionia"],
    },
    printings: [
      {
        printingId: null,
        otherFaceId: null,
        setId: "ogn",
        setName: "Origins",
        rarity: "rare",
        artVariant: "normal",
        isSigned: false,
        isOvernumbered: false,
        markerSlugs: [],
        distributionChannelSlugs: [],
        finish: "foil",
        size: "standard",
        artist: "League Splash Team",
        publicCode: "OGN-066/298",
        printedRulesText: "When I hold, you score 1 point.",
        printedEffectText: null,
        imageUrl: "https://example.com/ogn-066.png",
        flavorText: "“Remember this moment.”",
        language: "EN",
        printedName: "",
        printedYear: 2025,
      },
    ],
  };
}

describe("validateContribution", () => {
  it("accepts a complete state", () => {
    const result = validateContribution(fullState());
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("rejects an empty state", () => {
    const result = validateContribution(emptyFormState());
    expect(result.ok).toBe(false);
    const paths = result.errors.map((e) => e.path);
    expect(paths).toContain("card.name");
  });

  it("leaves the slug alone while the name it derives from is still missing", () => {
    const result = validateContribution(emptyFormState());
    expect(result.errors.map((e) => e.path)).not.toContain("slug");
  });

  it("reports a name that yields no slug", () => {
    const state = emptyFormState();
    state.card.name = "???";
    state.slug = "";
    const result = validateContribution(state);
    expect(result.errors.find((e) => e.path === "slug")).toBeDefined();
  });

  it("rejects a slug with uppercase letters", () => {
    const state = fullState();
    state.slug = "Ahri-Alluring";
    const result = validateContribution(state);
    expect(result.errors.find((e) => e.path === "slug")).toBeDefined();
  });

  it("rejects a non-https image URL", () => {
    const state = fullState();
    state.printings[0]!.imageUrl = "http://example.com/img.png";
    const result = validateContribution(state);
    expect(result.errors.find((e) => e.path === "printings[0].imageUrl")).toBeDefined();
  });

  it("rejects a lowercase language code", () => {
    const state = fullState();
    state.printings[0]!.language = "en";
    const result = validateContribution(state);
    expect(result.errors.find((e) => e.path === "printings[0].language")).toBeDefined();
  });

  it("rejects a 3-letter language code", () => {
    const state = fullState();
    state.printings[0]!.language = "ENG";
    const result = validateContribution(state);
    expect(result.errors.find((e) => e.path === "printings[0].language")).toBeDefined();
  });

  it("accepts a null printed year", () => {
    const state = fullState();
    state.printings[0]!.printedYear = null;
    const result = validateContribution(state);
    expect(result.errors.find((e) => e.path === "printings[0].printedYear")).toBeUndefined();
  });

  it("rejects a printed year below 1900", () => {
    const state = fullState();
    state.printings[0]!.printedYear = 1899;
    const result = validateContribution(state);
    expect(result.errors.find((e) => e.path === "printings[0].printedYear")).toBeDefined();
  });

  it("rejects a printed year above 2999", () => {
    const state = fullState();
    state.printings[0]!.printedYear = 3000;
    const result = validateContribution(state);
    expect(result.errors.find((e) => e.path === "printings[0].printedYear")).toBeDefined();
  });

  it("rejects a printing without a public_code", () => {
    const state = fullState();
    state.printings[0]!.publicCode = null;
    const result = validateContribution(state);
    expect(result.errors.find((e) => e.path === "printings[0].publicCode")).toBeDefined();
  });

  it("does not surface external_id errors when the slug is invalid", () => {
    const state = fullState();
    state.slug = "Not-A-Slug";
    const result = validateContribution(state);
    expect(result.errors.find((e) => e.path === "slug")).toBeDefined();
    expect(result.errors.find((e) => e.path === "card.external_id")).toBeUndefined();
  });
});

describe("buildContributionJson", () => {
  it("produces snake_case keys and includes all set fields", () => {
    const json = buildContributionJson(fullState(), STAMP);
    expect(json.card).toMatchObject({
      name: "Ahri, Alluring",
      types: ["unit"],
      super_types: ["champion"],
      domains: ["calm"],
      might: 4,
      energy: 5,
      power: 1,
      tags: ["Ahri", "Ionia"],
    });
    expect(json.printings[0]).toMatchObject({
      set_id: "ogn",
      set_name: "Origins",
      rarity: "rare",
      art_variant: "normal",
      finish: "foil",
      artist: "League Splash Team",
      public_code: "OGN-066/298",
      image_url: "https://example.com/ogn-066.png",
      language: "EN",
    });
  });

  it("appends the date stamp to external IDs so check-uniqueness.mjs accepts the PR", () => {
    const json = buildContributionJson(fullState(), STAMP);
    expect(json.card.external_id).toBe(`community:ahri-alluring--${STAMP}`);
    expect(json.printings[0]!.external_id).toBe(
      `community:ahri-alluring:OGN-066--${STAMP}:foil:en`,
    );
  });

  it("falls back to the printing index when publicCode is missing", () => {
    const state = fullState();
    state.printings[0]!.publicCode = null;
    const json = buildContributionJson(state, STAMP);
    expect(json.printings[0]!.external_id).toBe(`community:ahri-alluring:0--${STAMP}:foil:en`);
  });

  it("omits empty strings, nulls, and empty arrays", () => {
    const state = fullState();
    state.card.tags = [];
    state.printings[0]!.markerSlugs = [];
    state.printings[0]!.printedEffectText = null;
    state.printings[0]!.printedYear = null;
    const json = buildContributionJson(state, STAMP);
    expect(json.card).not.toHaveProperty("tags");
    expect(json.printings[0]).not.toHaveProperty("marker_slugs");
    expect(json.printings[0]).not.toHaveProperty("printed_effect_text");
    expect(json.printings[0]).not.toHaveProperty("printed_year");
  });

  it("emits printed_year as an integer when set", () => {
    const state = fullState();
    state.printings[0]!.printedYear = 2025;
    const json = buildContributionJson(state, STAMP);
    expect(json.printings[0]!.printed_year).toBe(2025);
  });

  it("falls back to the card name when a new English printing has no printed name", () => {
    const state = fullState();
    state.printings[0]!.printedName = "";
    const json = buildContributionJson(state, STAMP);
    expect(json.printings[0]!.printed_name).toBe("Ahri, Alluring");
  });

  it("leaves out a blank printed name on a new non-English printing", () => {
    const state = fullState();
    state.printings[0]!.language = "FR";
    const json = buildContributionJson(state, STAMP);
    expect(json.printings[0]).not.toHaveProperty("printed_name");
  });

  it("leaves out a blank printed name when correcting an existing printing", () => {
    const state = fullState();
    state.printings[0]!.printingId = PROMO_PRINTING_ID;
    const payload = buildSubmissionPayload(state, null);
    expect(payload.printings[0]).not.toHaveProperty("printed_name");
  });

  it("uses the printing's own printed name when set, even if equal to the card name", () => {
    const state = fullState();
    state.printings[0]!.printedName = "Ahri, Alluring";
    const json = buildContributionJson(state, STAMP);
    expect(json.printings[0]!.printed_name).toBe("Ahri, Alluring");
  });

  it("preserves a printing-specific printed name distinct from the card name", () => {
    const state = fullState();
    state.printings[0]!.printedName = "Ahri, séduisante";
    const json = buildContributionJson(state, STAMP);
    expect(json.printings[0]!.printed_name).toBe("Ahri, séduisante");
  });

  it("only emits is_signed when true", () => {
    const state = fullState();
    state.printings[0]!.isSigned = false;
    let json = buildContributionJson(state, STAMP);
    expect(json.printings[0]).not.toHaveProperty("is_signed");
    state.printings[0]!.isSigned = true;
    json = buildContributionJson(state, STAMP);
    expect(json.printings[0]!.is_signed).toBe(true);
  });

  it("trims whitespace from string fields", () => {
    const state = fullState();
    state.card.name = "  Ahri  ";
    state.printings[0]!.printedRulesText = "  text  ";
    const json = buildContributionJson(state, STAMP);
    expect(json.card.name).toBe("Ahri");
    expect(json.printings[0]!.printed_rules_text).toBe("text");
  });
});

describe("buildSubmissionPayload", () => {
  it("carries the slug and snake_case card fields without an external_id", () => {
    const payload = buildSubmissionPayload(fullState(), null);
    expect(payload.slug).toBe("ahri-alluring");
    expect(payload.card).toMatchObject({
      name: "Ahri, Alluring",
      types: ["unit"],
      super_types: ["champion"],
      domains: ["calm"],
      might: 4,
    });
    expect(payload.card).not.toHaveProperty("external_id");
  });

  it("emits at least one printing, each without an external_id", () => {
    const payload = buildSubmissionPayload(fullState(), null);
    expect(payload.printings.length).toBeGreaterThan(0);
    for (const printing of payload.printings) {
      expect(printing).not.toHaveProperty("external_id");
      expect(printing).toHaveProperty("public_code");
    }
  });

  it("trims the note and turns a blank note into null", () => {
    expect(buildSubmissionPayload(fullState(), "  spotted in OGN  ").submissionNote).toBe(
      "spotted in OGN",
    );
    expect(buildSubmissionPayload(fullState(), "   ").submissionNote).toBeNull();
    expect(buildSubmissionPayload(fullState(), null).submissionNote).toBeNull();
  });

  it("names the existing printing a row stands for, and leaves new rows unnamed", () => {
    const state = fullState();
    state.printings = [
      { ...state.printings[0]!, printingId: PROMO_PRINTING_ID },
      { ...state.printings[0]!, printingId: null },
    ];
    const payload = buildSubmissionPayload(state, null);
    expect(payload.printings[0]!.printing_id).toBe(PROMO_PRINTING_ID);
    expect(payload.printings[1]).not.toHaveProperty("printing_id");
  });

  it("sends the other side of a new double-sided printing in a shape the contract accepts", () => {
    const otherFaceId = "0199a000-0000-7000-8000-0000000000b0";
    const state = fullState();
    state.printings = [
      { ...state.printings[0]!, otherFaceId },
      { ...state.printings[0]!, printingId: PROMO_PRINTING_ID, otherFaceId },
    ];
    const parsed = cardSubmissionSchema.parse(buildSubmissionPayload(state, null));
    expect(parsed.printings[0]!.other_face_id).toBe(otherFaceId);
    expect(parsed.printings[1]).not.toHaveProperty("other_face_id");
  });

  it("produces an image payload the submission contract accepts with its printing id", () => {
    const parsed = cardSubmissionSchema.parse(buildSubmissionPayload(promoImageState(), null));
    expect(parsed.printings[0]).toMatchObject({
      printing_id: PROMO_PRINTING_ID,
      marker_slugs: ["promo"],
      public_code: "RAD-132/221",
    });
  });

  describe("against a baseline", () => {
    it("sends only the printing the contributor edited", () => {
      const baseline = fullState();
      const edited = fullState();
      edited.printings[0] = { ...edited.printings[0]!, artist: "Someone New" };

      const payload = buildSubmissionPayload(edited, null, baseline);
      expect(payload.printings).toHaveLength(1);
      expect(payload.printings[0]!.artist).toBe("Someone New");
    });

    it("sends nothing when only card fields changed", () => {
      const baseline = fullState();
      const edited = fullState();
      edited.card = { ...edited.card, energy: 9 };

      const payload = buildSubmissionPayload(edited, null, baseline);
      expect(payload.printings).toEqual([]);
      expect(payload.card.energy).toBe(9);
    });

    it("drops card fields the contributor left alone", () => {
      const baseline = fullState();
      const edited = fullState();
      edited.card = { ...edited.card, energy: 9 };

      const payload = buildSubmissionPayload(edited, null, baseline);
      expect(payload.card.energy).toBe(9);
      expect(payload.card.might).toBeUndefined();
      expect(payload.card.domains).toBeUndefined();
    });

    it("keeps the name even when it is unchanged", () => {
      const baseline = fullState();
      const edited = fullState();
      edited.card = { ...edited.card, power: 4 };

      const payload = buildSubmissionPayload(edited, null, baseline);
      expect(payload.card.name).toBe(baseline.card.name);
    });

    it("reads a reordered domain list as unchanged", () => {
      const baseline = fullState();
      const edited = fullState();
      edited.card = { ...edited.card, domains: [...edited.card.domains].toReversed() };

      const payload = buildSubmissionPayload(edited, null, baseline);
      expect(payload.card.domains).toBeUndefined();
    });

    it("sends every card field when there is no baseline", () => {
      const payload = buildSubmissionPayload(fullState(), null);
      expect(payload.card.domains).toBeDefined();
      expect(payload.card.might).toBeDefined();
    });

    it("sends a printing the contributor added", () => {
      const baseline = fullState();
      const edited = fullState();
      edited.printings = [
        ...edited.printings,
        { ...edited.printings[0]!, publicCode: "OGN-067/298" },
      ];

      const payload = buildSubmissionPayload(edited, null, baseline);
      expect(payload.printings).toHaveLength(1);
      expect(payload.printings[0]!.public_code).toBe("OGN-067/298");
    });

    it("sends a printing whose identity was corrected", () => {
      const baseline = fullState();
      const edited = fullState();
      edited.printings[0] = { ...edited.printings[0]!, finish: "normal" };

      const payload = buildSubmissionPayload(edited, null, baseline);
      expect(payload.printings).toHaveLength(1);
      expect(payload.printings[0]!.finish).toBe("normal");
    });

    it("does not treat a reordered slug list as an edit", () => {
      const baseline = fullState();
      baseline.printings[0] = { ...baseline.printings[0]!, markerSlugs: ["promo", "prerelease"] };
      const edited = fullState();
      edited.printings[0] = { ...edited.printings[0]!, markerSlugs: ["prerelease", "promo"] };

      expect(buildSubmissionPayload(edited, null, baseline).printings).toEqual([]);
    });

    it("sends every printing when no baseline is given", () => {
      const payload = buildSubmissionPayload(fullState(), null);
      expect(payload.printings.length).toBeGreaterThan(0);
    });
  });
});

describe("buildImagePatchState", () => {
  it("names the exact printing and its markers, so a promo is not mistaken for its base", () => {
    expect(promoImageState().printings[0]).toMatchObject({
      printingId: PROMO_PRINTING_ID,
      markerSlugs: ["promo"],
    });
  });

  it("carries the signed and overnumbered flags of the printing", () => {
    const state = buildImagePatchState({
      cardName: "Heimerdinger, Inventor",
      cardSlug: "heimerdinger-inventor",
      printing: stubPrinting({ publicCode: "RAD-132/221", isSigned: true, isOvernumbered: true }),
      setSlug: "rad",
      setName: "Radiant",
      imageUrl: "https://example.com/rad-132.png",
    });
    expect(state.printings[0]).toMatchObject({ isSigned: true, isOvernumbered: true });
  });

  it("keeps the printing id out of the contribution file, which has no such field", () => {
    const state = promoImageState();
    expect(validateContribution(state).ok).toBe(true);
    expect(buildContributionJson(state, STAMP).printings[0]).not.toHaveProperty("printing_id");
  });

  it("only fills the fields needed to identify the printing plus the image URL", () => {
    const printing = stubPrinting({
      publicCode: "OGN-066/298",
      finish: "foil",
      language: "EN",
      printedName: "Ahri, Alluring",
    });
    const state = buildImagePatchState({
      cardName: "Ahri, Alluring",
      cardSlug: "ahri-alluring",
      printing,
      setSlug: "ogn",
      setName: "Origins",
      imageUrl: "https://example.com/ogn-066.png",
    });
    expect(state.slug).toBe("ahri-alluring");
    expect(state.card.name).toBe("Ahri, Alluring");
    expect(state.card.domains).toEqual([]);
    expect(state.card.might).toBeNull();
    expect(state.printings).toHaveLength(1);
    expect(state.printings[0]).toMatchObject({
      setId: "ogn",
      setName: "Origins",
      finish: "foil",
      publicCode: "OGN-066/298",
      imageUrl: "https://example.com/ogn-066.png",
      language: "EN",
      printedName: "Ahri, Alluring",
    });
  });

  it("produces JSON that omits everything but the identifying fields and the image URL", () => {
    const printing = stubPrinting({
      publicCode: "OGN-066/298",
      finish: "foil",
      language: "EN",
      printedName: "Ahri, Alluring",
    });
    const state = buildImagePatchState({
      cardName: "Ahri, Alluring",
      cardSlug: "ahri-alluring",
      printing,
      setSlug: "ogn",
      setName: "Origins",
      imageUrl: "https://example.com/ogn-066.png",
    });
    const json = buildContributionJson(state, STAMP);
    expect(json.card).toEqual({
      name: "Ahri, Alluring",
      external_id: `community:ahri-alluring--${STAMP}`,
    });
    expect(json.printings[0]).toEqual({
      external_id: `community:ahri-alluring:OGN-066--${STAMP}:foil:en`,
      printed_name: "Ahri, Alluring",
      set_id: "ogn",
      set_name: "Origins",
      finish: "foil",
      public_code: "OGN-066/298",
      image_url: "https://example.com/ogn-066.png",
      language: "EN",
    });
  });

  it("validates as a complete contribution", () => {
    const printing = stubPrinting({ publicCode: "OGN-066/298" });
    const state = buildImagePatchState({
      cardName: "Ahri, Alluring",
      cardSlug: "ahri-alluring",
      printing,
      setSlug: "ogn",
      setName: "Origins",
      imageUrl: "https://example.com/ogn-066.png",
    });
    expect(validateContribution(state).ok).toBe(true);
  });

  it("omits image_url when the URL is empty (callers must guard on empty input)", () => {
    const printing = stubPrinting({ publicCode: "OGN-066/298" });
    const state = buildImagePatchState({
      cardName: "Ahri, Alluring",
      cardSlug: "ahri-alluring",
      printing,
      setSlug: "ogn",
      setName: "Origins",
      imageUrl: "",
    });
    const json = buildContributionJson(state, STAMP);
    expect(json.printings[0]).not.toHaveProperty("image_url");
  });

  it("rejects a non-https image URL", () => {
    const printing = stubPrinting({ publicCode: "OGN-066/298" });
    const state = buildImagePatchState({
      cardName: "Ahri, Alluring",
      cardSlug: "ahri-alluring",
      printing,
      setSlug: "ogn",
      setName: "Origins",
      imageUrl: "http://example.com/ogn-066.png",
    });
    const result = validateContribution(state);
    expect(result.ok).toBe(false);
    expect(result.errors.find((e) => e.path === "printings[0].imageUrl")).toBeDefined();
  });

  it.each(["EN", "FR"])("leaves out the printed name when the %s printing has none", (language) => {
    const printing = stubPrinting({
      publicCode: "OGN-066/298",
      finish: "foil",
      language,
      printedName: null,
    });
    const state = buildImagePatchState({
      cardName: "Ahri, Alluring",
      cardSlug: "ahri-alluring",
      printing,
      setSlug: "ogn",
      setName: "Origins",
      imageUrl: "https://example.com/ogn-066.png",
    });
    const payload = buildSubmissionPayload(state, null);
    expect(payload.printings[0]).not.toHaveProperty("printed_name");
  });
});

describe("prefillFromCatalogCard", () => {
  it("prefills the card with its catalog printings and resolves set slugs and names", () => {
    const card = stubCard({ slug: "ahri-alluring", name: "Ahri, Alluring" });
    const printing = stubPrinting({ cardId: "card-1", setId: "set-1" });
    const state = prefillFromCatalogCard("card-1", card, {
      printingsByCardId: new Map([["card-1", [printing]]]),
      sets: [{ id: "set-1", slug: "ogn", name: "Origins" }],
    });

    expect(state.slug).toBe("ahri-alluring");
    expect(state.printings).toHaveLength(1);
    expect(state.printings[0]?.setId).toBe("ogn");
    expect(state.printings[0]?.setName).toBe("Origins");
    expect(state.printings[0]?.printingId).toBe(printing.printingId);
  });

  it("returns no printings when the catalog has none for the card", () => {
    const card = stubCard();
    const state = prefillFromCatalogCard("card-2", card, {
      printingsByCardId: new Map(),
      sets: [],
    });

    expect(state.printings).toEqual([]);
  });
});
