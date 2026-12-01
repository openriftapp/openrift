import { labelMapOf } from "@openrift/shared/enum-label";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { CardListingRow } from "@/features/catalog-workspace/lib/card-listing-rows";

import { ListingPrintingDialog } from "./listing-printing-dialog";

const searched = vi.hoisted(() => ({ language: undefined as string | null | undefined }));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Link: ({ children }: { children: ReactNode }) => <a href="/create">{children}</a>,
}));
vi.mock("@/components/language-chip", () => ({
  LanguageChip: ({ code }: { code: string }) => <span>{code}</span>,
}));
vi.mock("@/hooks/use-enums", () => ({
  useEnumOrders: () => ({ labels: { finishes: labelMapOf({ foil: "Foil", normal: "Normal" }) } }),
}));

vi.mock("./listing-any-printing-combobox", () => ({
  ListingAnyPrintingCombobox: ({ language }: { language: string | null }) => {
    searched.language = language;
    return null;
  },
}));

function printing(
  printingId: string,
  shortCode: string,
  finish: string,
  language = "EN",
  markerSlugs: string[] = [],
) {
  return { printingId, shortCode, markerSlugs, finish, language, size: null };
}

const foldedPrintings = [
  printing("normal", "OGN-030", "normal", "KR", ["promo"]),
  printing("foil", "OGN-030", "foil", "KR"),
  printing("en-normal", "OGN-030", "normal"),
] as unknown as CardListingRow["assignablePrintings"];

function row(overrides: Partial<CardListingRow> = {}): CardListingRow {
  return {
    marketplace: "tcgplayer",
    product: {
      externalId: 4242,
      finish: "foil",
      language: "EN",
      marketCents: 100,
      lowCents: null,
      zeroLowCents: null,
      currency: "USD",
      recordedAt: new Date().toISOString(),
    },
    assignedPrintings: [],
    printingMappings: new Map(),
    assignablePrintings: [printing("p1", "OGN-030", "normal"), printing("p2", "OGN-030", "foil")],
    ...overrides,
  } as unknown as CardListingRow;
}

describe("ListingPrintingDialog", () => {
  it("picks a printing with the arrow keys", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row()}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={onPick}
      />,
    );

    await user.type(screen.getByRole("combobox", { name: "Printing" }), "foil");
    await user.keyboard("{ArrowDown}{Enter}");

    expect(onPick).toHaveBeenCalledExactlyOnceWith("p2");
  });

  it("disables printings the listing already points at", async () => {
    const user = userEvent.setup();
    const assigned = printing("p1", "OGN-030", "normal");
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row({
          assignedPrintings: [assigned] as unknown as CardListingRow["assignedPrintings"],
        })}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("combobox", { name: "Printing" }));
    await user.keyboard("{ArrowDown}");

    const options = await screen.findAllByRole("option");
    expect(options[0]).not.toHaveAttribute("aria-disabled", "true");
    expect(options[1]).toHaveAttribute("aria-disabled", "true");
  });

  it("explains when no printing carries the listing's language", () => {
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row({ assignablePrintings: [] })}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    expect(screen.getByText("No printing of this card carries its language.")).toBeInTheDocument();
  });

  it("lists every printing as soon as the dialog opens", () => {
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row()}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("searches every language of other cards for a Cardmarket listing", async () => {
    const user = userEvent.setup();
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row({ marketplace: "cardmarket" } as Partial<CardListingRow>)}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Search printings of all cards" }));

    expect(searched.language).toBeNull();
  });

  it("picks a printing with a click", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row()}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={onPick}
      />,
    );

    await user.click(screen.getAllByRole("option")[0] as HTMLElement);

    expect(onPick).toHaveBeenCalledExactlyOnceWith("p2");
  });

  it("lists the closest printings first and folds away those sharing nothing", async () => {
    const user = userEvent.setup();
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row({ assignablePrintings: foldedPrintings })}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    expect(screen.getByText("Differs in one attribute")).toBeInTheDocument();
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "KROGN-030::foil",
      "ENOGN-030::normal",
      "Show 1 more printing",
    ]);

    await user.click(screen.getByRole("option", { name: "Show 1 more printing" }));

    expect(screen.getByText("Differs in every attribute")).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("offers to create a printing when none matches every attribute", () => {
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row({
          assignablePrintings: [
            printing("p1", "OGN-030", "normal"),
          ] as unknown as CardListingRow["assignablePrintings"],
        })}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/No printing matches every attribute of this listing/u),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create a printing for it" })).toBeInTheDocument();
  });

  it("does not offer a new printing when one matches", () => {
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row()}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    expect(screen.queryByRole("link", { name: "Create a printing for it" })).toBeNull();
  });

  it("names the products a printing is already mapped to", () => {
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row({
          printingMappings: new Map([
            ["p1", [{ externalId: 99, printingId: "p1", finish: "normal", language: "FR" }]],
            ["p2", [{ externalId: 4242, printingId: "p2", finish: "normal", language: "EN" }]],
          ]),
        })}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    expect(screen.getByTitle("Mapped to #99 · FR · Normal")).toHaveTextContent("#99");
    expect(screen.getByTitle("Mapped to #4242 · EN · Normal")).toHaveTextContent(
      "this product, EN · Normal",
    );
  });

  it("unfolds the remaining printings from the keyboard", async () => {
    const user = userEvent.setup();
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row({ assignablePrintings: foldedPrintings })}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("combobox", { name: "Printing" }));
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");

    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("searches the folded printings too while a filter is typed", async () => {
    const user = userEvent.setup();
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row({ assignablePrintings: foldedPrintings })}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    await user.type(screen.getByRole("combobox", { name: "Printing" }), "promo");

    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "KROGN-030:promo:normal",
    ]);

    await user.clear(screen.getByRole("combobox", { name: "Printing" }));

    expect(screen.getByRole("option", { name: "Show 1 more printing" })).toBeInTheDocument();
  });

  it("keeps a printing this listing already points at in view", () => {
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row({
          assignablePrintings: foldedPrintings,
          assignedPrintings: [foldedPrintings[0]] as unknown as CardListingRow["assignedPrintings"],
        })}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(screen.queryByRole("option", { name: /Show/u })).toBeNull();
  });

  it("shows the marketplace and variant being mapped", () => {
    render(
      <ListingPrintingDialog
        cardSlug="jinx"
        row={row()}
        open
        pending={false}
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );

    expect(screen.getByText("TCGplayer")).toBeInTheDocument();
    expect(screen.getByText("Foil")).toBeInTheDocument();
  });
});
