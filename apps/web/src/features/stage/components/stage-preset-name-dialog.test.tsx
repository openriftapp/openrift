import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { StagePresetNameDialog } from "./stage-preset-name-dialog";

function dialog(open: boolean, onConfirm = vi.fn()) {
  return (
    <StagePresetNameDialog
      open={open}
      onOpenChange={vi.fn()}
      title="Save preset"
      description="Name it"
      confirmLabel="Save"
      initialName="Summoner Skirmish"
      pending={false}
      onConfirm={onConfirm}
    />
  );
}

describe("StagePresetNameDialog", () => {
  it("starts from the initial name again when the parent reopens it", async () => {
    const { rerender } = render(dialog(true));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Abandoned" } });

    rerender(dialog(false));
    rerender(dialog(true));

    expect(await screen.findByRole("textbox")).toHaveValue("Summoner Skirmish");
  });

  it("confirms the trimmed name on Enter", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(dialog(true, onConfirm));
    const input = await screen.findByRole("textbox");
    await user.clear(input);
    await user.type(input, " Baron Pit {Enter}");

    expect(onConfirm).toHaveBeenCalledWith("Baron Pit");
  });
});
