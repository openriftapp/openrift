import { cardSubmissionSchema } from "@openrift/shared/contracts/card-submissions";
import { describe, expect, it } from "vitest";

import type { ContributeFormState } from "@/features/contribute/lib/contribute-json";
import { emptyFormState, emptyPrinting } from "@/features/contribute/lib/contribute-json";
import {
  buildWizardPayload,
  differencesFrom,
  newPairedSideForm,
  wizardSteps,
} from "@/features/contribute/lib/contribute-wizard";

const GOLD: ContributeFormState = {
  slug: "gold",
  card: {
    name: "Gold",
    types: ["gear"],
    superTypes: ["token"],
    domains: [],
    might: null,
    energy: null,
    power: null,
    mightBonus: null,
    tags: [],
  },
  printings: [
    {
      ...emptyPrinting(),
      printingId: "0199a000-0000-7000-8000-000000000001",
      setId: "rad",
      setName: "Radiance",
      publicCode: "RAD-T05",
      rarity: "common",
      finish: "normal",
      artist: "Some Artist",
      language: "EN",
      printedName: "Gold",
    },
  ],
};

const BUFF_FACE = "0199a000-0000-7000-8000-0000000000bf";
const PHOTO = { url: "https://example.com/buff.jpg", edit: { quad: null, rotation: 90 as const } };

describe("differencesFrom", () => {
  const base = GOLD.printings[0]!;

  it("finds nothing on a copy of the base version", () => {
    expect(differencesFrom(base, { ...base })).toEqual(new Set());
  });

  it("counts a new printed name as a language difference", () => {
    expect(differencesFrom(base, { ...base, language: "FR", printedName: "Or" })).toEqual(
      new Set(["language"]),
    );
  });

  it("names each difference once, however many of its fields changed", () => {
    const changed = differencesFrom(base, {
      ...base,
      publicCode: "SFD-T05",
      setId: "sfd",
      setName: "Spiritforged",
      finish: "foil",
    });
    expect(changed).toEqual(new Set(["code", "finish"]));
  });

  it("finds nothing without a base version", () => {
    expect(differencesFrom(null, base)).toEqual(new Set());
  });
});

describe("wizardSteps", () => {
  it("describes a new card before asking for its other side", () => {
    expect(wizardSteps("new-card", false)).toEqual(["describe", "other-side", "photos", "send"]);
  });

  it("asks what differs only when the side does not match a known one", () => {
    expect(wizardSteps("new-version", false)).toEqual(["compare", "other-side", "photos", "send"]);
    expect(wizardSteps("new-version", true)).toEqual([
      "compare",
      "different",
      "other-side",
      "photos",
      "send",
    ]);
  });
});

const GOLD_FACE = "0199a000-0000-7000-8000-0000000000a0";

describe("buildWizardPayload", () => {
  it("pairs two listed sides by their faces, with no card changes and no printing claim", () => {
    const payload = buildWizardPayload({
      mode: "new-version",
      form: GOLD,
      ownFaceId: GOLD_FACE,
      pairedSide: {
        kind: "existing",
        faceId: BUFF_FACE,
        cardName: "Buff",
        publicCode: "RAD-T03",
        hasImage: true,
      },
      photos: { own: null, paired: null },
      note: "",
    });
    expect(payload.card).toEqual({ name: "Gold" });
    expect(payload.printings).toEqual([
      { sides: [{ face_id: GOLD_FACE }, { face_id: BUFF_FACE }] },
    ]);
    expect(cardSubmissionSchema.safeParse(payload).success).toBe(true);
  });

  it("describes a side that differs from every listed version and puts each photo on its side", () => {
    const payload = buildWizardPayload({
      mode: "new-version",
      form: GOLD,
      ownFaceId: null,
      pairedSide: {
        kind: "existing",
        faceId: BUFF_FACE,
        cardName: "Buff",
        publicCode: "RAD-T03",
        hasImage: false,
      },
      photos: { own: { url: "https://example.com/gold.jpg", edit: null }, paired: PHOTO },
      note: "Pulled from a booster",
    });
    const [own, paired] = payload.printings[0]?.sides ?? [];
    expect(own).toMatchObject({
      public_code: "RAD-T05",
      image_url: "https://example.com/gold.jpg",
    });
    expect(own).not.toHaveProperty("image_edit");
    expect(paired).toEqual({ face_id: BUFF_FACE, image_url: PHOTO.url, image_edit: PHOTO.edit });
    expect(payload.submissionNote).toBe("Pulled from a booster");
  });

  it("sends a described side with its own card and the shared set, language and finish", () => {
    const pairedForm = newPairedSideForm(GOLD.printings[0]!);
    pairedForm.card.name = "Glory";
    pairedForm.printings[0]!.finish = "foil";
    pairedForm.printings[0]!.publicCode = "RAD-T07";
    pairedForm.printings[0]!.printedRulesText = "Shine.";
    const payload = buildWizardPayload({
      mode: "new-version",
      form: GOLD,
      ownFaceId: GOLD_FACE,
      pairedSide: { kind: "new", form: pairedForm },
      photos: { own: null, paired: PHOTO },
      note: "",
    });
    expect(payload.printings[0]?.sides[1]).toEqual(
      expect.objectContaining({
        card: { name: "Glory" },
        public_code: "RAD-T07",
        set_id: "rad",
        language: "EN",
        finish: "normal",
        printed_rules_text: "Shine.",
        image_url: PHOTO.url,
        image_edit: PHOTO.edit,
      }),
    );
    expect(cardSubmissionSchema.safeParse(payload).success).toBe(true);
  });

  it("keeps every described field of a new card and leaves a single-sided card unpaired", () => {
    const form: ContributeFormState = {
      ...emptyFormState(),
      slug: "gilded-sentinel",
      card: { ...GOLD.card, name: "Gilded Sentinel", superTypes: [], energy: 3 },
      printings: [{ ...emptyPrinting(), publicCode: "RAD-142", setId: "rad" }],
    };
    const payload = buildWizardPayload({
      mode: "new-card",
      form,
      ownFaceId: null,
      pairedSide: { kind: "none" },
      photos: { own: null, paired: null },
      note: "",
    });
    expect(payload.card).toEqual(
      expect.objectContaining({ name: "Gilded Sentinel", energy: 3, types: ["gear"] }),
    );
    expect(payload.printings[0]?.sides).toHaveLength(1);
  });
});
