import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { CollectionSelectionBar } from "./collection-selection-bar";

describe("CollectionSelectionBar", () => {
  it("opens Edit details with the selected copies", async () => {
    const user = userEvent.setup();
    const openAction = vi.fn();
    render(
      <CollectionSelectionBar
        mode="select"
        selected={new Set(["a", "b"])}
        moveIsPending={false}
        disposeIsPending={false}
        openAction={openAction}
        onClear={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit details" }));

    expect(openAction).toHaveBeenCalledExactlyOnceWith("editDetails", ["a", "b"]);
  });
});
