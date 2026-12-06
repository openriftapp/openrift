// @vitest-environment jsdom
import type {
  AdminPrintingResponse,
  CandidatePrintingResponse,
} from "@openrift/shared/types/api/admin";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

// The real chip reads language colors from the /init suspense query.
vi.mock("@/components/language-chip", () => ({
  LanguageChip: ({ code }: { code: string }) => <span>{code}</span>,
}));
vi.mock("@/features/cards/components/card-text", () => ({
  CardText: ({ text }: { text: string }) => <span>formatted: {text}</span>,
}));

import type { AttentionGroup } from "@/features/admin/lib/attention-items";

import { AttentionChangeList } from "./attention-change-list";

const cardGroup: AttentionGroup = {
  key: "card:c1",
  kind: "card",
  title: "Card",
  printingLabel: null,
  language: null,
  printingId: null,
  imageUrl: null,
  candidate: null,
  changes: [
    {
      key: "card:c1:name",
      field: "name",
      label: "Name",
      current: "Lux, Lady of Luminosity",
      proposed: "Lux, Lady of Light",
      kind: "value",
    },
    {
      key: "card:c1:might",
      field: "might",
      label: "Might",
      current: 3,
      proposed: 5,
      kind: "value",
    },
  ],
  summary: null,
  closest: null,
};

const newPrintingGroup: AttentionGroup = {
  key: "new-printing:cp1",
  kind: "new-printing",
  title: "New printing",
  printingLabel: "EN:OGN-042::foil",
  language: "EN",
  printingId: null,
  imageUrl: null,
  candidate: null,
  changes: [],
  summary: "foil · epic · Riot Artist",
  closest: null,
};

const linkedPrintingGroup: AttentionGroup = {
  key: "printing:cp2",
  kind: "printing",
  title: "Printing",
  printingLabel: "EN:OGN-001::normal",
  language: "EN",
  printingId: "prt-1",
  imageUrl: null,
  candidate: null,
  changes: [
    {
      key: "printing:cp2:artist",
      field: "artist",
      label: "Artist",
      current: "Old Artist",
      proposed: "New Artist",
      kind: "value",
    },
  ],
  summary: null,
  closest: null,
};

const printingTargets = [
  { id: "prt-1", label: "OGN-001 · EN" },
  { id: "prt-2", label: "OGN-002 · EN" },
];

function renderList(overrides: Partial<React.ComponentProps<typeof AttentionChangeList>> = {}) {
  const onToggle = vi.fn();
  const onEdit = vi.fn();
  render(
    <AttentionChangeList
      groups={[cardGroup]}
      ticked={new Set(["card:c1:name", "card:c1:might"])}
      edits={new Map()}
      onToggle={onToggle}
      onEdit={onEdit}
      {...overrides}
    />,
  );
  return { onToggle, onEdit };
}

describe("AttentionChangeList", () => {
  it("shows the group header and one row per change", () => {
    renderList();
    expect(screen.getByText("Card")).toBeInTheDocument();
    expect(screen.getByText("Name")).toBeInTheDocument();
    expect(screen.getByText("Might")).toBeInTheDocument();
    expect(screen.getByText("Lux, Lady of Light")).toBeInTheDocument();
  });

  it("names a printing group by its catalog printing id", () => {
    renderList({ groups: [linkedPrintingGroup], ticked: new Set(["printing:cp2:artist"]) });

    expect(screen.getByText("Printing")).toBeInTheDocument();
    expect(screen.getByText(/OGN-001::normal/u)).toBeInTheDocument();
  });

  it("opens the linked printing from its printing id", async () => {
    const onOpenPrinting = vi.fn();
    renderList({ groups: [linkedPrintingGroup], readOnly: true, onOpenPrinting });

    await userEvent.click(screen.getByRole("button", { name: /OGN-001::normal/u }));
    expect(onOpenPrinting).toHaveBeenCalledWith("prt-1");
  });

  it("keeps a new printing's id as plain text", () => {
    renderList({
      groups: [newPrintingGroup],
      ticked: new Set(["new-printing:cp1"]),
      onOpenPrinting: vi.fn(),
    });

    expect(screen.getByText(/OGN-042::foil/u)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /OGN-042::foil/u })).not.toBeInTheDocument();
  });

  it("drops the ticks and the editors in read-only mode", () => {
    renderList({ readOnly: true });
    expect(screen.getByText("Name")).toBeInTheDocument();
    expect(screen.getByText("Lux, Lady of Light")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Name" })).not.toBeInTheDocument();
  });

  it("reports a toggle by change key", async () => {
    const { onToggle } = renderList();
    await userEvent.click(screen.getByRole("checkbox", { name: "Might" }));
    expect(onToggle).toHaveBeenCalledWith("card:c1:might");
  });

  it("opens an inline editor from the pencil and reports the new value", async () => {
    const { onEdit } = renderList();
    await userEvent.click(screen.getByRole("button", { name: "Edit Name" }));
    const input = screen.getByDisplayValue("Lux, Lady of Light");
    await userEvent.type(input, "!");
    expect(onEdit).toHaveBeenCalledWith("card:c1:name", "Lux, Lady of Light!");
  });

  it("clears a number to no value and ignores text that is not a whole number", async () => {
    const { onEdit } = renderList();
    await userEvent.click(screen.getByRole("button", { name: "Edit Might" }));
    const input = screen.getByDisplayValue("5");
    await userEvent.clear(input);
    expect(onEdit).toHaveBeenLastCalledWith("card:c1:might", null);
    onEdit.mockClear();
    await userEvent.type(input, "x");
    expect(onEdit).toHaveBeenLastCalledWith("card:c1:might", 5);
  });

  it("keeps a trailing comma in a list while typing and passes the parsed list up", async () => {
    const listGroup: AttentionGroup = {
      ...cardGroup,
      changes: [
        {
          key: "card:c1:domains",
          field: "domains",
          label: "Domains",
          current: ["fury"],
          proposed: ["fury", "calm"],
          kind: "value",
        },
      ],
    };
    function Stateful() {
      const [edits, setEdits] = useState<Map<string, unknown>>(new Map());
      return (
        <AttentionChangeList
          groups={[listGroup]}
          ticked={new Set(["card:c1:domains"])}
          edits={edits}
          onToggle={vi.fn()}
          onEdit={(key, value) => setEdits((prev) => new Map(prev).set(key, value))}
        />
      );
    }
    render(<Stateful />);
    await userEvent.click(screen.getByRole("button", { name: "Edit Domains" }));
    const input = screen.getByDisplayValue("fury, calm");

    await userEvent.type(input, ", ");

    expect(input).toHaveValue("fury, calm, ");
  });

  it("links a new printing straight from the menu", async () => {
    const onLinkGroup = vi.fn();
    renderList({
      groups: [newPrintingGroup],
      ticked: new Set(["new-printing:cp1"]),
      printingTargets,
      onLinkGroup,
    });
    await userEvent.click(screen.getByRole("button", { name: "Link to existing…" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "OGN-002 · EN" }));
    expect(onLinkGroup).toHaveBeenCalledWith(newPrintingGroup, "prt-2");
  });

  it("moves a linked printing group and leaves out its own printing", async () => {
    const onMoveGroup = vi.fn();
    renderList({
      groups: [linkedPrintingGroup],
      ticked: new Set(["printing:cp2:artist"]),
      printingTargets,
      onMoveGroup,
    });
    await userEvent.click(screen.getByRole("button", { name: "Move to another printing…" }));
    expect(await screen.findByRole("menuitem", { name: "OGN-002 · EN" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "OGN-001 · EN" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "OGN-002 · EN" }));
    expect(onMoveGroup).toHaveBeenCalledWith(linkedPrintingGroup, "prt-2");
  });

  it("keeps the move control off a new-printing group", () => {
    renderList({
      groups: [newPrintingGroup],
      ticked: new Set(["new-printing:cp1"]),
      printingTargets,
      onMoveGroup: vi.fn(),
    });
    expect(
      screen.queryByRole("button", { name: "Move to another printing…" }),
    ).not.toBeInTheDocument();
  });

  it("names the printing and links to its full review when a handler is given", async () => {
    const onOpenNewPrinting = vi.fn();
    renderList({
      groups: [
        {
          ...newPrintingGroup,
          candidate: { id: "cp1" } as CandidatePrintingResponse,
        },
      ],
      ticked: new Set(["new-printing:cp1"]),
      onOpenNewPrinting,
    });

    expect(screen.getByText(/OGN-042::foil/u)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show the face row" }));
    expect(onOpenNewPrinting).toHaveBeenCalledWith("cp1");
  });

  it("falls back to the summary when the card has no printing to compare with", () => {
    renderList({ groups: [newPrintingGroup], ticked: new Set(["new-printing:cp1"]) });
    expect(screen.getByText("foil · epic · Riot Artist")).toBeInTheDocument();
  });

  it("says which face a contributor named for the other face", () => {
    renderList({
      groups: [
        {
          ...newPrintingGroup,
          candidate: {
            id: "cp1",
            pairedSide: {
              faceId: "face-buff",
              cardName: "Buff",
              cardSlug: "buff",
              publicCode: "RAD-T03-EN",
            },
          } as CandidatePrintingResponse,
        },
      ],
      ticked: new Set(["new-printing:cp1"]),
    });
    expect(screen.getByText(/Double-faced, with Buff \(RAD-T03-EN\)/u)).toBeInTheDocument();
  });

  it("compares a new printing with the closest existing one and flags a near match", () => {
    renderList({
      groups: [
        {
          ...newPrintingGroup,
          closest: {
            printing: {
              id: "prt-1",
              expectedPrintingId: "EN:OGN-042:promo:foil",
              language: "EN",
            } as AdminPrintingResponse,
            rows: [
              {
                field: "shortCode",
                label: "Short code",
                incoming: "OGN-042-P",
                existing: "OGN-042",
                differs: true,
              },
              {
                field: "finish",
                label: "Finish",
                incoming: "foil",
                existing: "foil",
                differs: false,
              },
            ],
            differingLabels: ["Short code"],
            sharesFace: false,
          },
        },
      ],
      ticked: new Set(["new-printing:cp1"]),
    });

    expect(screen.getByText("OGN-042-P")).toBeInTheDocument();
    expect(screen.getByText("OGN-042")).toBeInTheDocument();
    expect(
      screen.getByText("Differs only in short code. This may be the existing printing."),
    ).toBeInTheDocument();
  });

  it("says a paired new printing reuses the face it is compared with", () => {
    renderList({
      groups: [
        {
          ...newPrintingGroup,
          closest: {
            printing: {
              id: "prt-1",
              expectedPrintingId: "EN:RAD-T05:normal",
              language: "EN",
            } as AdminPrintingResponse,
            rows: [],
            differingLabels: ["Artist", "Rarity", "Flavor text"],
            sharesFace: true,
          },
        },
      ],
      ticked: new Set(["new-printing:cp1"]),
    });

    expect(
      screen.getByText(
        "Creating it reuses the face of this printing, which differs in artist, rarity and flavor text.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/This may be the existing printing/u)).not.toBeInTheDocument();
  });

  it("drops the checkbox when the block is not selectable", () => {
    renderList({
      groups: [newPrintingGroup],
      ticked: new Set(["new-printing:cp1"]),
      selectable: false,
    });
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("marks a new printing that an earlier submission already proposed", () => {
    renderList({
      groups: [newPrintingGroup],
      ticked: new Set(["new-printing:cp1"]),
      repeatedNewPrintings: new Set(["new-printing:cp1"]),
    });
    expect(screen.getByText("Same printing as a submission above.")).toBeInTheDocument();
  });

  it("replaces the tick with the reason when the printing cannot be created as sent", () => {
    renderList({
      groups: [{ ...newPrintingGroup, candidate: { id: "cp1" } as CandidatePrintingResponse }],
      ticked: new Set(["new-printing:cp1"]),
      blockedNewPrintings: new Map([["cp1", "Language “JP” is not on the admin list"]]),
    });

    expect(screen.getByText(/Cannot be created as sent/u)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("hides the link control when no handler is given", () => {
    renderList({ groups: [newPrintingGroup], ticked: new Set(["new-printing:cp1"]) });
    expect(screen.queryByRole("button", { name: "Link to existing…" })).not.toBeInTheDocument();
  });

  it("previews rules text formatted and flavor text as plain italics", () => {
    renderList({
      groups: [
        {
          ...linkedPrintingGroup,
          changes: [
            {
              key: "printing:cp2:printedRulesText",
              field: "printedRulesText",
              label: "Printed Rules",
              current: "[Accelerate]",
              proposed: "[Accelerate] :rb_energy_2:",
              kind: "text",
            },
            {
              key: "printing:cp2:flavorText",
              field: "flavorText",
              label: "Flavor Text",
              current: null,
              proposed: "The light (never) fades.",
              kind: "text",
            },
          ],
        },
      ],
      readOnly: true,
    });

    expect(screen.getByText("formatted: [Accelerate]")).toBeInTheDocument();
    expect(screen.getByText("formatted: [Accelerate] :rb_energy_2:")).toBeInTheDocument();
    expect(screen.getByText("The light (never) fades.")).toHaveClass("italic");
    expect(screen.queryByText("formatted: The light (never) fades.")).not.toBeInTheDocument();
  });

  it("marks what changed on each side and shows the group image", () => {
    renderList({
      groups: [
        {
          ...linkedPrintingGroup,
          imageUrl: "https://cdn.test/lux.png",
          changes: [
            {
              key: "printing:cp2:printedRulesText",
              field: "printedRulesText",
              label: "Printed Rules",
              current: "Draw 1 card.",
              proposed: "Draw 2 cards.",
              kind: "text",
            },
          ],
        },
      ],
      readOnly: true,
    });

    const marks = [...document.querySelectorAll("mark")].map((mark) => mark.textContent);
    expect(marks).toEqual(["1", "card", "2", "cards"]);
    expect(screen.getByText("Now")).toBeInTheDocument();
    expect(screen.getByText("Incoming")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Printed card" })).toHaveAttribute(
      "href",
      "https://cdn.test/lux.png",
    );
  });

  it("frames a battlefield's image change in landscape", () => {
    renderList({
      groups: [
        {
          ...linkedPrintingGroup,
          changes: [
            {
              key: "printing:cp2:imageUrl",
              field: "imageUrl",
              label: "Image",
              current: "https://cdn.test/old.png",
              proposed: "https://cdn.test/new.png",
              kind: "image",
            },
          ],
        },
      ],
      readOnly: true,
      landscape: true,
    });

    const frames = [...document.querySelectorAll("img")].map((img) => img.parentElement);
    expect(frames).toHaveLength(2);
    for (const frame of frames) {
      expect(frame).toHaveClass("aspect-card-landscape");
      expect(frame).not.toHaveClass("aspect-card");
    }
  });

  it("marks an edited row", () => {
    renderList({ edits: new Map([["card:c1:name", "Lux"]]) });
    expect(screen.getByText("You are editing the incoming value.")).toBeInTheDocument();
  });
});
