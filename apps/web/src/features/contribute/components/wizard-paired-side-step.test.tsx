import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/features/cards/hooks/use-cards", () => ({
  useCatalogOnDemand: () => ({ catalog: { allPrintings: [], cardsById: {} }, error: null }),
}));
vi.mock("@/hooks/use-enums", () => ({
  useEnumOrders: () => ({ labels: { finishes: {} } }),
}));
vi.mock("@/features/contribute/lib/contribute-paired-side", () => ({
  pairableSides: () => [
    { faceId: "face-gold", cardName: "Gold", publicCode: "OGN-T05", finish: "normal" },
  ],
  sharesCode: () => false,
}));

import { WizardPairedSideStep } from "@/features/contribute/components/wizard-paired-side-step";
import type { ContributeWizardApi } from "@/features/contribute/hooks/use-contribute-wizard";
import { emptyFormState } from "@/features/contribute/lib/contribute-json";

type Choice = { kind: "none" } | { kind: "new" } | { kind: "existing"; faceId: string };

function Harness({ initial }: { initial: Choice | null }) {
  const [pairedSide, setPairedSide] = useState<Choice | null>(initial);
  const form = emptyFormState();
  form.printings[0]!.setId = "OGN";
  const wizard = {
    own: { form },
    paired: { form: emptyFormState(), validate: () => true },
    pairedSide,
    matchedFaceId: null,
    choosePairedSide: setPairedSide,
    goBack: vi.fn(),
    goNext: vi.fn(),
  } as unknown as ContributeWizardApi;
  return <WizardPairedSideStep wizard={wizard} />;
}

describe("WizardPairedSideStep", () => {
  it("asks about the back before listing any cards", () => {
    render(<Harness initial={null} />);

    expect(screen.getByRole("radio", { name: /The normal card back/u })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Gold/u })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("lists the cards once the contributor says another card is on the back", async () => {
    const user = userEvent.setup();
    render(<Harness initial={{ kind: "none" }} />);

    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
    await user.click(screen.getByRole("radio", { name: /Another card is printed on the back/u }));

    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: /Gold/u }));
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("opens with the list when a listed side was already picked", () => {
    render(<Harness initial={{ kind: "existing", faceId: "face-gold" }} />);

    expect(screen.getByRole("radio", { name: /Gold/u })).toBeChecked();
  });
});
