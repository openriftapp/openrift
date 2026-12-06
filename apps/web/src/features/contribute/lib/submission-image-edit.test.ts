import type { ImageQuad } from "@openrift/shared/contracts/admin/card-images";
import type { CardSubmissionInput } from "@openrift/shared/contracts/card-submissions";
import { describe, expect, it } from "vitest";

import {
  EMPTY_PHOTO_DRAFT,
  photoFromDraft,
  photoLinkUsable,
  submissionImageEdit,
  turnImage,
  withImageEdit,
} from "./submission-image-edit";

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
  it("sends the corners even on the photo's edges, so the result takes the card's proportions", () => {
    expect(submissionImageEdit(WHOLE, 0)).toEqual({ quad: WHOLE, rotation: 0 });
    expect(submissionImageEdit(WHOLE, 180)).toEqual({ quad: WHOLE, rotation: 180 });
  });

  it("sends the corners once they moved onto the card", () => {
    expect(submissionImageEdit(CARD, 0)).toEqual({ quad: CARD, rotation: 0 });
  });

  it("puts corners dragged past each other back in clockwise order", () => {
    const crossed: ImageQuad = [CARD[0], CARD[2], CARD[1], CARD[3]];

    expect(submissionImageEdit(crossed, 0)).toEqual({ quad: CARD, rotation: 0 });
  });
});

describe("withImageEdit", () => {
  const payload: CardSubmissionInput = {
    slug: "ahri-alluring",
    card: { name: "Ahri, Alluring" },
    printings: [{ sides: [{ public_code: "OGN-066/298", image_url: "/media/submissions/a.jpg" }] }],
    submissionNote: null,
  };

  it("leaves the payload alone without an edit", () => {
    expect(withImageEdit(payload, null)).toBe(payload);
  });

  it("attaches the edit to the printing the photo is for", () => {
    const edit = { quad: CARD, rotation: 90 as const };

    expect(withImageEdit(payload, edit).printings[0]).toEqual({
      sides: [
        { public_code: "OGN-066/298", image_url: "/media/submissions/a.jpg", image_edit: edit },
      ],
    });
  });
});

describe("photoLinkUsable", () => {
  it("accepts no link and an https link", () => {
    expect(photoLinkUsable(EMPTY_PHOTO_DRAFT)).toBe(true);
    expect(photoLinkUsable({ ...EMPTY_PHOTO_DRAFT, link: " https://example.com/a.jpg " })).toBe(
      true,
    );
  });

  it("rejects a link the server would refuse", () => {
    expect(photoLinkUsable({ ...EMPTY_PHOTO_DRAFT, link: "http://example.com/a.jpg" })).toBe(false);
    expect(photoLinkUsable({ ...EMPTY_PHOTO_DRAFT, link: "www.example.com/a.jpg" })).toBe(false);
  });
});

describe("photoFromDraft", () => {
  const upload = { url: "/media/submissions/p.webp", width: 600, height: 840 };

  it("sends an uploaded photo with its crop", () => {
    expect(photoFromDraft({ upload, corners: CARD, rotation: 0, link: "" })).toEqual({
      url: upload.url,
      edit: { quad: CARD, rotation: 0 },
    });
  });

  it("sends an untouched upload with its full-photo corners", () => {
    expect(photoFromDraft({ upload, corners: WHOLE, rotation: 0, link: "" })).toEqual({
      url: upload.url,
      edit: { quad: WHOLE, rotation: 0 },
    });
  });

  it("falls back to a pasted link, and to nothing without one", () => {
    expect(photoFromDraft({ ...EMPTY_PHOTO_DRAFT, link: " https://example.com/a.jpg " })).toEqual({
      url: "https://example.com/a.jpg",
      edit: null,
    });
    expect(photoFromDraft(EMPTY_PHOTO_DRAFT)).toBeNull();
  });
});
