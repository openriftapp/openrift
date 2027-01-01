// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { stubPrinting } from "@/test/factories";

import type { StoreRequestChoice } from "./store-request-dialog";
import { StoreRequestDialog } from "./store-request-dialog";

vi.mock("@/hooks/use-enums", () => ({ useEnumOrders: () => ({ labels: {} }) }));

const choice: StoreRequestChoice = { printing: stubPrinting(), max: 2 };

function renderDialog(props: { error?: unknown; pending?: boolean } = {}) {
  const onConfirm = vi.fn();
  render(
    <StoreRequestDialog
      mode="request"
      storeName="Hexgate"
      cardName="Jinx"
      choices={[choice]}
      pending={props.pending ?? false}
      error={props.error ?? null}
      onConfirm={onConfirm}
      onClose={vi.fn()}
    />,
  );
  return onConfirm;
}

describe("StoreRequestDialog", () => {
  it("sends the chosen number, capped at what the store has", async () => {
    const onConfirm = renderDialog();
    const more = screen.getByRole("button", { name: "One more" });
    await userEvent.click(more);
    expect(more).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Send request" }));
    expect(onConfirm).toHaveBeenCalledWith(choice.printing.printingId, 2);
  });

  it("shows a refusal inside the dialog", () => {
    renderDialog({ error: new Error("Only 1 copy is still available") });
    expect(screen.getByText("Only 1 copy is still available")).toBeInTheDocument();
  });
});
