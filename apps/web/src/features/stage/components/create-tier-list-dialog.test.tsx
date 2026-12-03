import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/features/stage/hooks/use-tier-lists", () => ({
  useCreateTierList: () => ({ mutate: captured.mutate, isPending: false }),
}));

const { CreateTierListDialog } = await import("./create-tier-list-dialog");

describe("CreateTierListDialog", () => {
  it("creates the list on Enter in the title field", async () => {
    const user = userEvent.setup();
    render(<CreateTierListDialog open onOpenChange={vi.fn()} />);
    await user.type(await screen.findByLabelText("Title"), " Patch picks {Enter}");

    expect(captured.mutate).toHaveBeenCalledWith({ title: "Patch picks" }, expect.anything());
  });

  it("does not create a list with a blank title on Enter", async () => {
    const user = userEvent.setup();
    captured.mutate.mockClear();
    render(<CreateTierListDialog open onOpenChange={vi.fn()} />);
    await user.type(await screen.findByLabelText("Title"), "   {Enter}");

    expect(captured.mutate).not.toHaveBeenCalled();
  });
});
