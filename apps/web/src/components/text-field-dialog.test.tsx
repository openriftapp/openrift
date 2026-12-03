import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { TextFieldDialog } from "./text-field-dialog";

function Harness({
  onSubmit,
  canSubmit,
  error,
}: {
  onSubmit: () => void;
  canSubmit?: boolean;
  error?: string;
}) {
  const [value, setValue] = useState("");
  return (
    <TextFieldDialog
      open
      onOpenChange={vi.fn()}
      title="Rename participant"
      description="Shown on the standings"
      label="New name"
      value={value}
      onValueChange={setValue}
      inputProps={{ maxLength: 20 }}
      error={error ? <p role="alert">{error}</p> : null}
      submitLabel="Save"
      canSubmit={canSubmit}
      pending={false}
      onSubmit={onSubmit}
    />
  );
}

describe("TextFieldDialog", () => {
  it("labels the field and keeps submit off while the value is blank", async () => {
    const user = userEvent.setup();
    render(<Harness onSubmit={vi.fn()} />);
    const input = await screen.findByLabelText("New name");
    expect(input).toHaveAttribute("maxLength", "20");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(input, "   ");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("submits on Enter once the value has text", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    await user.type(await screen.findByLabelText("New name"), "Ahri{Enter}");
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("follows an explicit canSubmit over the blank check", async () => {
    const user = userEvent.setup();
    render(<Harness onSubmit={vi.fn()} canSubmit={false} />);
    await user.type(await screen.findByLabelText("New name"), "Ahri");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("shows the inline error inside the dialog", async () => {
    render(<Harness onSubmit={vi.fn()} error="That name is already used." />);
    expect(await screen.findByRole("alert")).toHaveTextContent("That name is already used.");
  });
});
