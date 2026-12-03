import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { EnergySparkline } from "./energy-sparkline";

afterEach(cleanup);

function barHeights(): string[] {
  return [...screen.getByRole("img").querySelectorAll<HTMLElement>("[style]")].map(
    (bar) => bar.style.height,
  );
}

describe("EnergySparkline", () => {
  it("floors non-empty bars at 8% and leaves empty costs at zero height", () => {
    render(
      <EnergySparkline
        label="Energy curve"
        curve={[
          { energy: "1", count: 12 },
          { energy: "2", count: 0 },
          { energy: "3", count: 1 },
          { energy: "4", count: 6 },
        ]}
      />,
    );
    expect(barHeights()).toEqual(["100%", "0%", "8%", "50%"]);
  });
});
