import { describe, expect, it } from "vitest";

import { acceptSubmissionInputSchema } from "./catalog-review.js";

describe("acceptSubmissionInputSchema", () => {
  it("rejects a paired side sent with a new printing", () => {
    const result = acceptSubmissionInputSchema.safeParse({
      candidateCardId: "019cfc3b-0389-744b-837c-792fd586300e",
      newPrintings: [
        {
          candidatePrintingId: "019cfc3b-03d3-7dac-86c9-27900cd43727",
          printingFields: {},
          pairedSide: { faceId: "019cfc3b-03d3-7dac-86c9-27900cd43728" },
        },
      ],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ code: "unrecognized_keys", keys: ["pairedSide"] }),
    );
  });
});
