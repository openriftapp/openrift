// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CardText } from "./card-text";

vi.mock("@/hooks/use-keyword-styles", () => ({
  useKeywordStyles: () => ({ Backup: { color: "#123456", darkText: false } }),
}));
vi.mock("@/hooks/use-keyword-reverse-map", () => ({ useKeywordReverseMap: () => new Map() }));

describe("CardText", () => {
  it("renders an interactive keyword as a pressable that reports the keyword", () => {
    const onKeywordClick = vi.fn();
    render(<CardText text="[Backup 2] when played" onKeywordClick={onKeywordClick} />);

    const chip = screen.getByRole("button", { name: "Backup 2" });
    expect(chip.dataset.slot).toBe("pressable");
    fireEvent.click(chip);
    expect(onKeywordClick).toHaveBeenCalledWith("Backup");
  });

  it("renders a non-interactive keyword without a button", () => {
    render(<CardText text="[Backup]" interactive={false} />);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Backup")).toBeTruthy();
  });
});
