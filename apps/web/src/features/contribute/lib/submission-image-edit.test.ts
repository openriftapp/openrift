import type { ImageQuad } from "@openrift/shared/contracts/admin/card-images";
import type { CardSubmissionInput } from "@openrift/shared/contracts/card-submissions";
import { describe, expect, it } from "vitest";

import { submissionImageEdit, turnImage, withImageEdit } from "./submission-image-edit";

const PHOTO = { width: 600, height: 840 };

const WHOLE: ImageQuad = [
  { x: 0, y: 0 },
  { x: 600, y: 0 },
  { x: 600, y: 840 },
  { x: 0, y: 840 },
];

const CARD: ImageQuad = [
  { x: 40, y: 30 },
  { x: 560, y: 50 },
  { x: 550, y: 800 },
  { x: 30, y: 790 },
];

describe("turnImage", () => {
  it("turns a quarter clockwise to the right and wraps after a full turn", () => {
    expect(turnImage(0, "right")).toBe(90);
    expect(turnImage(270, "right")).toBe(0);
  });

  it("turns a quarter counter-clockwise to the left", () => {
    expect(turnImage(0, "left")).toBe(270);
    expect(turnImage(90, "left")).toBe(0);
  });
});

describe("submissionImageEdit", () => {
  it("is null for a photo left as uploaded", () => {
    expect(submissionImageEdit(PHOTO, WHOLE, 0)).toBeNull();
  });

  it("sends only the turn when the corners stay on the photo's edges", () => {
    expect(submissionImageEdit(PHOTO, WHOLE, 180)).toEqual({ quad: null, rotation: 180 });
  });

  it("sends the corners once they moved onto the card", () => {
    expect(submissionImageEdit(PHOTO, CARD, 0)).toEqual({ quad: CARD, rotation: 0 });
  });

  it("puts corners dragged past each other back in clockwise order", () => {
    const crossed: ImageQuad = [CARD[0], CARD[2], CARD[1], CARD[3]];

    expect(submissionImageEdit(PHOTO, crossed, 0)).toEqual({ quad: CARD, rotation: 0 });
  });
});

describe("withImageEdit", () => {
  const payload: CardSubmissionInput = {
    slug: "ahri-alluring",
    card: { name: "Ahri, Alluring" },
    printings: [{ public_code: "OGN-066/298", image_url: "/media/submissions/a.jpg" }],
    submissionNote: null,
  };

  it("leaves the payload alone without an edit", () => {
    expect(withImageEdit(payload, null)).toBe(payload);
  });

  it("attaches the edit to the printing the photo is for", () => {
    const edit = { quad: CARD, rotation: 90 as const };

    expect(withImageEdit(payload, edit).printings[0]).toEqual({
      public_code: "OGN-066/298",
      image_url: "/media/submissions/a.jpg",
      image_edit: edit,
    });
  });
});
