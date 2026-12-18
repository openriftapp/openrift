import { describe, expect, it } from "vitest";

import {
  BULK_ALTERED,
  BULK_KEEP,
  BULK_NOT_PROXY,
  BULK_PROXY,
  BULK_UNALTERED,
  BULK_UNRECORDED,
  bulkCopyDetailsPatch,
} from "@/features/collections/lib/bulk-copy-details";

describe("bulkCopyDetailsPatch", () => {
  it("is empty when nothing changed", () => {
    expect(
      bulkCopyDetailsPatch({ condition: BULK_KEEP, altered: BULK_KEEP, proxy: BULK_KEEP }),
    ).toEqual({});
  });

  it("sets or clears proxy status independently of condition and alterations", () => {
    const unchanged = { condition: BULK_KEEP, altered: BULK_KEEP };
    expect(bulkCopyDetailsPatch({ ...unchanged, proxy: BULK_PROXY })).toEqual({ isProxy: true });
    expect(bulkCopyDetailsPatch({ ...unchanged, proxy: BULK_NOT_PROXY })).toEqual({
      isProxy: false,
    });
  });

  it("sets only the condition", () => {
    expect(
      bulkCopyDetailsPatch({ condition: "near-mint", altered: BULK_KEEP, proxy: BULK_KEEP }),
    ).toEqual({
      condition: "near-mint",
    });
  });

  it("clears condition and grading for not recorded", () => {
    expect(
      bulkCopyDetailsPatch({ condition: BULK_UNRECORDED, altered: BULK_KEEP, proxy: BULK_KEEP }),
    ).toEqual({
      condition: null,
      grader: null,
      grade: null,
    });
  });

  it("marks copies altered or not altered", () => {
    expect(
      bulkCopyDetailsPatch({ condition: BULK_KEEP, altered: BULK_ALTERED, proxy: BULK_KEEP }),
    ).toEqual({
      isAltered: true,
    });
    expect(
      bulkCopyDetailsPatch({ condition: BULK_KEEP, altered: BULK_UNALTERED, proxy: BULK_KEEP }),
    ).toEqual({
      isAltered: false,
    });
  });

  it("combines both fields", () => {
    expect(
      bulkCopyDetailsPatch({ condition: "played", altered: BULK_ALTERED, proxy: BULK_KEEP }),
    ).toEqual({
      condition: "played",
      isAltered: true,
    });
  });
});
