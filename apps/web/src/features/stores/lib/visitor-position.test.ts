import { afterEach, describe, expect, it, vi } from "vitest";

import { readVisitorPosition } from "./visitor-position";

type Success = (position: { coords: { latitude: number; longitude: number } }) => void;
type Failure = (error: { code: number; PERMISSION_DENIED: number }) => void;

function stubGeolocation(answer: (success: Success, failure: Failure) => void) {
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: answer } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readVisitorPosition", () => {
  it("rounds the position to about a kilometre", async () => {
    stubGeolocation((success) => success({ coords: { latitude: 52.37589, longitude: 9.73201 } }));
    expect(await readVisitorPosition()).toEqual({
      status: "ok",
      position: { latitude: 52.38, longitude: 9.73 },
    });
  });

  it("tells a refusal from a failure", async () => {
    stubGeolocation((_, failure) => failure({ code: 1, PERMISSION_DENIED: 1 }));
    expect(await readVisitorPosition()).toEqual({ status: "failed", reason: "denied" });
    stubGeolocation((_, failure) => failure({ code: 3, PERMISSION_DENIED: 1 }));
    expect(await readVisitorPosition()).toEqual({ status: "failed", reason: "unavailable" });
  });

  it("copes with a browser that has no location", async () => {
    vi.stubGlobal("navigator", {});
    expect(await readVisitorPosition()).toEqual({ status: "failed", reason: "unavailable" });
  });
});
