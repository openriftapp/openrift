import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { KeywordBadge } from "./keyword-badge";

describe("KeywordBadge", () => {
  it("paints the keyword in its colour with light text", () => {
    render(<KeywordBadge name="Shield" color="#2a6fdb" />);
    expect(screen.getByText("Shield")).toHaveStyle({
      backgroundColor: "#2a6fdb",
      color: "#ffffff",
    });
  });

  it("switches to dark text on a light colour", () => {
    render(<KeywordBadge name="Accelerate" color="#f5d76e" darkText />);
    expect(screen.getByText("Accelerate")).toHaveStyle({ color: "#1a1a1a" });
  });

  it("leaves an uncoloured keyword unstyled", () => {
    render(<KeywordBadge name="Tank" color={null} />);
    expect(screen.getByText("Tank")).not.toHaveAttribute("style");
  });
});
