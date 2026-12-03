import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SegmentedControl } from "./segmented-control";

const OPTIONS = [
  { value: "mine", label: "Mine" },
  { value: "all", label: "All" },
] as const;

describe("SegmentedControl", () => {
  it("marks the current value pressed and reports a newly picked one", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <SegmentedControl
        aria-label="Printings"
        options={OPTIONS}
        value="mine"
        onValueChange={onValueChange}
      />,
    );

    expect(screen.getByRole("group", { name: "Printings" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mine" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("false");

    await user.click(screen.getByRole("button", { name: "All" }));
    expect(onValueChange).toHaveBeenCalledWith("all");
  });

  it("keeps the value when the pressed segment is clicked again", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <SegmentedControl
        aria-label="Printings"
        options={OPTIONS}
        value="mine"
        onValueChange={onValueChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Mine" }));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("names an icon segment by its aria label", () => {
    render(
      <SegmentedControl
        aria-label="Display"
        options={[
          { value: "grid", label: null, ariaLabel: "Grid view" },
          { value: "list", label: null, ariaLabel: "List view" },
        ]}
        value="list"
        onValueChange={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: "List view" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("ignores every click while disabled", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <SegmentedControl
        aria-label="Printings"
        options={OPTIONS}
        value="mine"
        onValueChange={onValueChange}
        disabled
      />,
    );

    await user.click(screen.getByRole("button", { name: "All" }));
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
