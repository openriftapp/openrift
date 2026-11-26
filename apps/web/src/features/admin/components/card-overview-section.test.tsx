import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  CandidateCardFieldKey,
  FieldDef,
} from "@/features/admin/components/candidate-field-defs";

const captured = vi.hoisted(() => ({ checkSource: vi.fn(), checkPrintings: vi.fn() }));

vi.mock("@/features/admin/hooks/use-admin-card-mutations", () => ({
  useCheckCandidateCards: () => ({ mutate: captured.checkSource, isPending: false }),
  useCheckAllCandidatePrintings: () => ({ mutate: captured.checkPrintings, isPending: false }),
}));

vi.mock("@/hooks/use-enums", () => ({
  useEnumOrders: () => ({
    labels: { rarities: {}, finishes: { foil: "Foil" }, cardSizes: {}, artVariants: {} },
  }),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to: _to,
    params: _params,
    search,
    children,
    ...props
  }: {
    to: string;
    params: unknown;
    search: Record<string, string>;
    children?: React.ReactNode;
  }) => (
    <a href={`/admin/cards/fury-rune?${new URLSearchParams(search).toString()}`} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/features/admin/hooks/use-markers", () => ({
  useMarkers: () => ({ data: { markers: [] } }),
}));

vi.mock("@/features/catalog-workspace/hooks/use-value-labels", () => ({
  useValueLabels: () => ({ markers: {}, channels: {} }),
}));

vi.mock("@/features/admin/hooks/use-languages", () => ({
  useLanguages: () => ({ data: { languages: [{ code: "EN", name: "English" }] } }),
}));

// The real chip reads language colors from the /init suspense query.
vi.mock("@/components/language-chip", () => ({
  LanguageChip: ({ code }: { code: string }) => <span>{code}</span>,
}));

import { makeAdminCardDetail, makeAdminPrinting } from "@/test/factories";

import { CardOverviewSection } from "./card-overview-section";

const fields: FieldDef<CandidateCardFieldKey>[] = [
  { key: "name", label: "Name" },
  { key: "might", label: "Might" },
  { key: "externalId", label: "External ID", readOnly: true },
];

function renderSection(overrides: Partial<React.ComponentProps<typeof CardOverviewSection>> = {}) {
  const printing = makeAdminPrinting({ id: "p-1", shortCode: "UNL-131", language: "EN" });
  const detail = makeAdminCardDetail({ printings: [printing] });
  return render(
    <CardOverviewSection
      detail={detail}
      card={{ name: "Fury Rune", might: null, externalId: "x-1" }}
      cardFields={fields}
      sourceGroups={[]}
      attentionCount={0}
      invalidates={[]}
      isAdmin
      cardSlug="fury-rune"
      listSearch={{ set: "unl" }}
      onOpenPrinting={vi.fn()}
      onOpenAttention={vi.fn()}
      {...overrides}
    />,
  );
}

beforeEach(() => {
  captured.checkSource.mockReset();
  captured.checkPrintings.mockReset();
});

describe("CardOverviewSection", () => {
  it("lists the fields the card carries, and leaves the blank and read-only ones out", () => {
    renderSection();

    expect(screen.getByText("Name")).toBeInTheDocument();
    expect(screen.queryByText("Might")).not.toBeInTheDocument();
    expect(screen.queryByText("External ID")).not.toBeInTheDocument();
  });

  it("links each filled field to its row under fields and printings", () => {
    renderSection();

    expect(screen.getByRole("link", { name: "Edit Name" })).toHaveAttribute(
      "href",
      "/admin/cards/fury-rune?set=unl&section=printings&focusField=name",
    );
    expect(screen.queryByRole("link", { name: "Edit Might" })).toBeNull();
  });

  it("opens the printing a cell names", async () => {
    const onOpenPrinting = vi.fn();
    const user = userEvent.setup();
    renderSection({ onOpenPrinting });

    await user.click(screen.getByRole("button", { name: /^UNL-131, /u }));

    expect(onOpenPrinting).toHaveBeenCalledWith("p-1");
  });

  it("checks a source's rows from the sidebar", async () => {
    const user = userEvent.setup();
    renderSection({
      sourceGroups: [
        {
          key: "gallery",
          label: "gallery",
          isContributor: false,
          isTrusted: true,
          rowCount: 1,
          isChecked: false,
          candidateCardIds: ["cc-1"],
          uncheckedPrintingIds: ["cp-1"],
        },
      ],
    });

    await user.click(screen.getByRole("button", { name: "Check" }));

    expect(captured.checkSource).toHaveBeenCalledWith({
      cardId: expect.any(String),
      candidateCardIds: ["cc-1"],
    });
    expect(captured.checkPrintings).toHaveBeenCalledWith({ extraIds: ["cp-1"] });
  });

  it("offers the way to Attention only while something waits there", () => {
    const { queryByText } = renderSection();
    expect(queryByText("waiting on a decision")).toBeNull();

    renderSection({ attentionCount: 3 });
    expect(screen.getByText("waiting on a decision")).toBeInTheDocument();
  });
});
