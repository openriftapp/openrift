import { describe, expect, it } from "vitest";

import { reviewImageSrc } from "./review-image-src";

describe("reviewImageSrc", () => {
  it("routes a contributor photo through the edit preview", () => {
    const photo = "/media/submissions/0198f000-0000-7000-8000-00000000000a.jpg";

    expect(reviewImageSrc(photo)).toBe(
      `/api/admin/v1/card-submissions/upload-preview?url=${encodeURIComponent(photo)}`,
    );
  });

  it("leaves any other image alone", () => {
    expect(reviewImageSrc("https://example.test/card.png")).toBe("https://example.test/card.png");
  });
});
