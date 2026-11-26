import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeCandidatePrinting, resetIdCounter } from "@/test/factories";

const detailState: { data: unknown } = { data: undefined };

vi.mock("@/features/cards/components/catalog-card-slug-search", () => ({
  CatalogCardSlugSearch: ({ onPick }: { onPick: (slug: string) => void }) => (
    <button type="button" onClick={() => onPick("gold")}>
      Pick Gold
    </button>
  ),
}));

vi.mock("@/features/admin/hooks/use-admin-card-queries", () => ({
  useAdminCardDetail: (slug: string) =>
    slug === ""
      ? { data: undefined, isPending: false }
      : { data: detailState.data, isPending: false },
}));

const { CandidateSideSearch } = await import("./candidate-side-search");

beforeEach(() => {
  resetIdCounter();
  const fr1 = makeCandidatePrinting({ id: "cp-fr-1", shortCode: "RAD-T05", language: "FR" });
  const fr2 = makeCandidatePrinting({ id: "cp-fr-2", shortCode: "RAD-T05", language: "FR" });
  const en = makeCandidatePrinting({ id: "cp-en", shortCode: "RAD-T05", language: "EN" });
  const linked = makeCandidatePrinting({
    id: "cp-linked",
    shortCode: "UNL-T05",
    language: "FR",
    printingId: "p-1",
  });
  detailState.data = {
    card: { id: "gold-id", name: "Gold" },
    candidatePrintings: [fr1, fr2, en, linked],
    candidatePrintingGroups: [
      {
        mostCommonShortCode: "RAD-T05",
        shortCodes: ["cp-fr-1", "cp-fr-2"],
        expectedPrintingId: "",
        language: "FR",
        suggestedPrintingId: null,
      },
    ],
  };
});

describe("CandidateSideSearch", () => {
  it("offers one row per unlinked group in the printing's language and hands back the group", async () => {
    const onPick = vi.fn();
    render(<CandidateSideSearch language="FR" onPick={onPick} />);

    await userEvent.click(screen.getByRole("button", { name: "Pick Gold" }));
    const rows = screen.getAllByRole("button", { name: /RAD-T05/u });
    expect(rows).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /UNL-T05/u })).not.toBeInTheDocument();

    await userEvent.click(rows[0]!);
    expect(onPick).toHaveBeenCalledWith(
      expect.objectContaining({
        cardId: "gold-id",
        candidatePrintingIds: ["cp-fr-1", "cp-fr-2"],
      }),
    );
  });

  it("says so when the card has no unlinked rows in that language", async () => {
    render(<CandidateSideSearch language="SC" onPick={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "Pick Gold" }));
    expect(screen.getByText("No unlinked SC rows on this card.")).toBeInTheDocument();
  });
});
