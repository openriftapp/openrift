import type { Position } from "@/features/stores/lib/store-management-queries";

export type PositionFailure = "denied" | "unavailable";

export type PositionResult =
  | { status: "ok"; position: Position }
  | { status: "failed"; reason: PositionFailure };

/** About a kilometre, which is all a store search needs to know. */
function coarse(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Asks the visitor for permission the first time. */
export function readVisitorPosition(): Promise<PositionResult> {
  // oxlint-disable-next-line promise/avoid-new -- the browser API takes callbacks
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) {
      resolve({ status: "failed", reason: "unavailable" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          status: "ok",
          position: { latitude: coarse(coords.latitude), longitude: coarse(coords.longitude) },
        }),
      (error) =>
        resolve({
          status: "failed",
          reason: error.code === error.PERMISSION_DENIED ? "denied" : "unavailable",
        }),
      { maximumAge: 600_000, timeout: 15_000 },
    );
  });
}
