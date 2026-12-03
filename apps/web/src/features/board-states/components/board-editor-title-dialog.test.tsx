import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { BoardEditorTitleDialog } from "./board-editor-title-dialog";

function dialog(open: boolean) {
  return (
    <BoardEditorTitleDialog
      title="Who wins the lane?"
      open={open}
      onOpenChange={vi.fn()}
      onTitle={vi.fn()}
    />
  );
}

describe("BoardEditorTitleDialog", () => {
  it("starts from the current title again when the parent reopens it", async () => {
    const { rerender } = render(dialog(true));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Abandoned" } });

    rerender(dialog(false));
    rerender(dialog(true));

    expect(await screen.findByRole("textbox")).toHaveValue("Who wins the lane?");
  });

  it("applies the trimmed title on Enter and closes", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onTitle = vi.fn();
    render(
      <BoardEditorTitleDialog
        title="Who wins the lane?"
        open
        onOpenChange={onOpenChange}
        onTitle={onTitle}
      />,
    );
    const input = await screen.findByRole("textbox");
    await user.clear(input);
    await user.type(input, " Who takes Baron? {Enter}");

    expect(onTitle).toHaveBeenCalledWith("Who takes Baron?");
    expect(onOpenChange.mock.calls.at(-1)?.[0]).toBe(false);
  });

  it("closes from Cancel without applying the draft", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onTitle = vi.fn();
    render(
      <BoardEditorTitleDialog
        title="Who wins the lane?"
        open
        onOpenChange={onOpenChange}
        onTitle={onTitle}
      />,
    );
    await user.type(await screen.findByRole("textbox"), " edited");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onTitle).not.toHaveBeenCalled();
    expect(onOpenChange.mock.calls.at(-1)?.[0]).toBe(false);
  });
});
