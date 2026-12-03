import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { stubPrinting } from "@/test/factories";

vi.mock("@/features/groups/hooks/use-loans", () => ({
  useLoanBorrowerOptions: () => ({ data: { members: [], recentNames: ["Jinx"] } }),
  useCreateLoan: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/features/groups/components/trade-row-parts", () => ({
  CardMetaLine: () => null,
}));

const { LendCardDialog } = await import("./lend-card-dialog");

describe("LendCardDialog", () => {
  it("fills the borrower name from a recent name by keyboard", async () => {
    const user = userEvent.setup();
    render(
      <LendCardDialog
        open
        onOpenChange={vi.fn()}
        printing={stubPrinting()}
        cardName="Annie"
        maxQuantity={2}
      />,
    );

    const nameInput = screen.getByRole("textbox", { name: "Borrower name" });
    await user.click(nameInput);
    await user.tab();
    expect(document.activeElement).toHaveTextContent("Jinx");
    await user.keyboard("{Enter}");

    expect(nameInput).toHaveValue("Jinx");
  });
});
