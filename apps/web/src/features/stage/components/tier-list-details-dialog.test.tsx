import type { TierListResponse } from "@openrift/shared/types/api/tier-list";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("@/features/stage/hooks/use-tier-lists", () => ({
  useUpdateTierList: () => ({ mutate: captured.mutate, isPending: false }),
}));

const { TierListDetailsDialog } = await import("./tier-list-details-dialog");

const TIER_LIST = {
  id: "list-1",
  title: "Best legends",
  description: "Patch notes",
} as TierListResponse;

function dialog(open: boolean) {
  return <TierListDetailsDialog tierList={TIER_LIST} open={open} onOpenChange={vi.fn()} />;
}

describe("TierListDetailsDialog", () => {
  it("starts from the saved title again when the parent reopens it", async () => {
    const { rerender } = render(dialog(true));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Abandoned" } });

    rerender(dialog(false));
    rerender(dialog(true));

    expect(await screen.findByLabelText("Title")).toHaveValue("Best legends");
  });

  it("saves on Enter in the title field", async () => {
    const user = userEvent.setup();
    render(dialog(true));
    const input = await screen.findByLabelText("Title");
    await user.clear(input);
    await user.type(input, "Patch picks{Enter}");

    expect(captured.mutate).toHaveBeenCalledWith(
      { id: "list-1", title: "Patch picks", description: "Patch notes" },
      expect.anything(),
    );
  });
});
