import { isAcceptCardField } from "@openrift/shared/contracts/admin/card-mutations";
import { fixTypography } from "@openrift/shared/fix-typography";
import type { CandidatePrintingResponse } from "@openrift/shared/types/api/admin";
import type { EnumOrders } from "@openrift/shared/types/enums";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { EnumLabels } from "@/lib/enum-labels";

import type { FieldDef } from "./candidate-field-defs";
import { candidateCardFieldDefs, buildNewCardFields } from "./candidate-field-defs";
import { CandidateSpreadsheet } from "./candidate-spreadsheet";

const markerField: FieldDef = {
  key: "markerSlugs",
  label: "Markers",
  array: true,
  labeledOptions: [
    { value: "champion", label: "champion" },
    { value: "unit", label: "unit" },
    { value: "spell", label: "spell" },
  ],
};

describe("CandidateSpreadsheet multi-select", () => {
  it("batches toggles and only calls onActiveChange when the dropdown closes", async () => {
    const user = userEvent.setup();
    const onActiveChange = vi.fn();

    render(
      <CandidateSpreadsheet
        fields={[markerField]}
        activeRow={{ markerSlugs: ["champion"] }}
        candidateRows={[]}
        onActiveChange={onActiveChange}
      />,
    );

    await user.click(screen.getByText("champion"));

    await user.click(await screen.findByRole("option", { name: "champion" }));
    await user.click(screen.getByRole("option", { name: "unit" }));
    await user.click(screen.getByRole("option", { name: "spell" }));

    expect(onActiveChange).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");

    expect(onActiveChange).toHaveBeenCalledTimes(1);
    expect(onActiveChange).toHaveBeenCalledWith("markerSlugs", ["unit", "spell"]);
  });

  it("does not call onActiveChange when closed with no net changes", async () => {
    const user = userEvent.setup();
    const onActiveChange = vi.fn();

    render(
      <CandidateSpreadsheet
        fields={[markerField]}
        activeRow={{ markerSlugs: ["champion"] }}
        candidateRows={[]}
        onActiveChange={onActiveChange}
      />,
    );

    await user.click(screen.getByText("champion"));
    await user.click(await screen.findByRole("option", { name: "unit" }));
    await user.click(screen.getByRole("option", { name: "unit" }));
    await user.keyboard("{Escape}");

    expect(onActiveChange).not.toHaveBeenCalled();
  });

  it("passes null when all items are deselected", async () => {
    const user = userEvent.setup();
    const onActiveChange = vi.fn();

    render(
      <CandidateSpreadsheet
        fields={[markerField]}
        activeRow={{ markerSlugs: ["champion"] }}
        candidateRows={[]}
        onActiveChange={onActiveChange}
      />,
    );

    await user.click(screen.getByText("champion"));
    await user.click(await screen.findByRole("option", { name: "champion" }));
    await user.keyboard("{Escape}");

    expect(onActiveChange).toHaveBeenCalledTimes(1);
    expect(onActiveChange).toHaveBeenCalledWith("markerSlugs", null);
  });

  it("filters the options by the search field", async () => {
    const user = userEvent.setup();
    const onActiveChange = vi.fn();

    render(
      <CandidateSpreadsheet
        fields={[markerField]}
        activeRow={{ markerSlugs: ["champion"] }}
        candidateRows={[]}
        onActiveChange={onActiveChange}
      />,
    );

    await user.click(screen.getByText("champion"));

    const search = await screen.findByPlaceholderText("Search markers…");
    expect(document.activeElement).toBe(search);
    await user.keyboard("spe");

    expect(screen.queryByRole("option", { name: "champion" })).toBeNull();
    await user.click(screen.getByRole("option", { name: "spell" }));
    await user.keyboard("{Escape}");

    expect(onActiveChange).toHaveBeenCalledWith("markerSlugs", ["champion", "spell"]);
  });
});

describe("CandidateSpreadsheet candidate click", () => {
  it("copies the normalized value, not the raw candidate", async () => {
    const user = userEvent.setup();
    const onCellClick = vi.fn();
    const rulesField: FieldDef = {
      key: "printedRulesText",
      label: "Printed Rules",
      multiline: true,
    };
    const raw = "[Empower] :rb_energy_2:";
    const fixed = "[Empower :rb_energy_2:]";

    render(
      <CandidateSpreadsheet
        fields={[rulesField]}
        activeRow={{ printedRulesText: "placeholder" }}
        candidateRows={[
          {
            id: "cand-1",
            provider: "gallery",
            checkedAt: null,
            printedRulesText: raw,
          } as unknown as CandidatePrintingResponse,
        ]}
        normalizeCandidate={(key, value) =>
          key === "printedRulesText" && typeof value === "string"
            ? fixTypography(value, { costKeywords: ["Empower"] })
            : value
        }
        onCellClick={onCellClick}
      />,
    );

    await user.click(screen.getByRole("button", { name: `Use ${fixed} for Printed Rules` }));

    expect(onCellClick).toHaveBeenCalledWith("printedRulesText", fixed, "cand-1");
  });
});

describe("CandidateSpreadsheet keyboard accept", () => {
  const nameField: FieldDef = { key: "printedName", label: "Printed name" };
  const rows = [
    {
      id: "cand-1",
      provider: "gallery",
      checkedAt: null,
      printedName: "Jinx",
    } as unknown as CandidatePrintingResponse,
  ];

  async function tabTo(user: ReturnType<typeof userEvent.setup>, target: HTMLElement) {
    for (let step = 0; step < 10 && document.activeElement !== target; step++) {
      await user.tab();
    }
  }

  function renderSheet(active: string, onCellClick = vi.fn()) {
    return {
      onCellClick,
      ...render(
        <CandidateSpreadsheet
          fields={[nameField]}
          activeRow={{ printedName: active }}
          candidateRows={rows}
          onCellClick={onCellClick}
        />,
      ),
    };
  }

  it("reaches the accept cell by Tab and accepts with Enter and Space", async () => {
    const user = userEvent.setup();
    const { onCellClick } = renderSheet("Vi");

    const cell = screen.getByRole("button", { name: "Use Jinx for Printed name" });
    await tabTo(user, cell);
    expect(cell).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");

    expect(onCellClick).toHaveBeenCalledTimes(2);
    expect(onCellClick).toHaveBeenCalledWith("printedName", "Jinx", "cand-1");
  });

  it("keeps focus on the cell once its value is in use, and accepts nothing more", async () => {
    const user = userEvent.setup();
    const onCellClick = vi.fn();
    const { rerender } = renderSheet("Vi", onCellClick);

    await tabTo(user, screen.getByRole("button", { name: "Use Jinx for Printed name" }));
    await user.keyboard("{Enter}");
    rerender(
      <CandidateSpreadsheet
        fields={[nameField]}
        activeRow={{ printedName: "Jinx" }}
        candidateRows={rows}
        onCellClick={onCellClick}
      />,
    );

    const cell = screen.getByRole("button", { name: "Printed name Jinx is in use" });
    expect(cell).toHaveFocus();
    expect(cell).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Enter}");
    expect(onCellClick).toHaveBeenCalledOnce();
  });
});

describe("CandidateSpreadsheet agreed-fields fold", () => {
  it("opens and closes the folded fields from the keyboard", async () => {
    const user = userEvent.setup();
    const foldedField: FieldDef = { key: "flavorText", label: "Flavor", collapsible: true };
    render(
      <CandidateSpreadsheet
        fields={[foldedField]}
        activeRow={{ flavorText: "Boom" }}
        candidateRows={[
          {
            id: "cand-1",
            provider: "gallery",
            checkedAt: null,
            flavorText: "Boom",
          } as unknown as CandidatePrintingResponse,
        ]}
      />,
    );

    const toggle = screen.getByRole("button", { name: /1 field everyone agrees on/u });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    toggle.focus();
    await user.keyboard("{Enter}");

    expect(screen.getByRole("button", { name: "Hide" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Flavor")).toBeInTheDocument();
  });
});

describe("CandidateSpreadsheet reverse array order", () => {
  const tagsField: FieldDef = { key: "tags", label: "Tags", array: true };

  it("reverses the active array value when the reverse button is clicked", async () => {
    const user = userEvent.setup();
    const onActiveChange = vi.fn();

    render(
      <CandidateSpreadsheet
        fields={[tagsField]}
        activeRow={{ tags: ["alpha", "beta"] }}
        candidateRows={[]}
        onActiveChange={onActiveChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Reverse Tags order" }));

    expect(onActiveChange).toHaveBeenCalledTimes(1);
    expect(onActiveChange).toHaveBeenCalledWith("tags", ["beta", "alpha"]);
  });

  it("does not offer a reverse button for a single-value array", () => {
    render(
      <CandidateSpreadsheet
        fields={[tagsField]}
        activeRow={{ tags: ["alpha"] }}
        candidateRows={[]}
        onActiveChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Reverse Tags order" })).toBeNull();
  });

  it("does not offer a reverse button when editing is disabled", () => {
    render(
      <CandidateSpreadsheet
        fields={[tagsField]}
        activeRow={{ tags: ["alpha", "beta"] }}
        candidateRows={[]}
      />,
    );

    expect(screen.queryByRole("button", { name: "Reverse Tags order" })).toBeNull();
  });
});

describe("CandidateSpreadsheet free-text array (tags) editing", () => {
  const tagsField: FieldDef = { key: "tags", label: "Tags", array: true };

  it("swaps the active cell to the chip input on click", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <CandidateSpreadsheet
        fields={[tagsField]}
        activeRow={{ tags: ["poro"] }}
        candidateRows={[]}
        onActiveChange={vi.fn()}
      />,
    );

    expect(container.querySelector('[data-slot="combobox-chip-input"]')).toBeNull();

    await user.click(screen.getByText("poro"));

    expect(container.querySelector('[data-slot="combobox-chip-input"]')).not.toBeNull();
  });

  it("commits an added tag through onActiveChange", async () => {
    const user = userEvent.setup();
    const onActiveChange = vi.fn();
    const { container } = render(
      <CandidateSpreadsheet
        fields={[tagsField]}
        activeRow={{ tags: ["poro"] }}
        candidateRows={[]}
        onActiveChange={onActiveChange}
      />,
    );

    await user.click(screen.getByText("poro"));
    const input = container.querySelector('[data-slot="combobox-chip-input"]') as HTMLInputElement;
    await user.type(input, "yordle{Enter}");

    expect(onActiveChange).toHaveBeenLastCalledWith("tags", ["poro", "yordle"]);
  });

  it("does not use the chip input for option-backed array fields", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <CandidateSpreadsheet
        fields={[markerField]}
        activeRow={{ markerSlugs: ["champion"] }}
        candidateRows={[]}
        onActiveChange={vi.fn()}
      />,
    );

    await user.click(screen.getByText("champion"));

    expect(container.querySelector('[data-slot="combobox-chip-input"]')).toBeNull();
  });
});

describe("CandidateSpreadsheet required text editing", () => {
  const nameField: FieldDef = { key: "name", label: "Name" };

  function renderName(
    onActiveChange: (field: string, value: unknown) => void,
    requiredKeys: string[],
  ) {
    render(
      <CandidateSpreadsheet
        fields={[nameField]}
        activeRow={{ name: "Poro" }}
        candidateRows={[]}
        requiredKeys={requiredKeys}
        onActiveChange={onActiveChange}
      />,
    );
  }

  it("focuses the editor as soon as the cell opens it", () => {
    renderName(vi.fn(), []);

    fireEvent.click(screen.getByText("Poro"));

    expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
  });

  it("refuses a blank required value and says so next to the cell", async () => {
    const user = userEvent.setup();
    const onActiveChange = vi.fn();
    renderName(onActiveChange, ["name"]);

    await user.click(screen.getByText("Poro"));
    await user.clear(screen.getByRole("textbox", { name: "Name" }));
    await user.keyboard("{Enter}");

    expect(onActiveChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Name is required.");
    expect(screen.getByText("Poro")).toBeInTheDocument();
  });

  it("clears the message once a value is saved", async () => {
    const user = userEvent.setup();
    const onActiveChange = vi.fn();
    renderName(onActiveChange, ["name"]);

    await user.click(screen.getByText("Poro"));
    await user.clear(screen.getByRole("textbox", { name: "Name" }));
    await user.keyboard("{Enter}");
    await user.click(screen.getByText("Poro"));
    await user.clear(screen.getByRole("textbox", { name: "Name" }));
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Fizz{Enter}");

    expect(onActiveChange).toHaveBeenCalledWith("name", "Fizz");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("describes the editor by the message while it shows and drops it on Escape", async () => {
    const user = userEvent.setup();
    renderName(vi.fn(), ["name"]);

    await user.click(screen.getByText("Poro"));
    await user.clear(screen.getByRole("textbox", { name: "Name" }));
    await user.keyboard("{Enter}");
    await user.click(screen.getByText("Poro"));

    expect(screen.getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription(
      "Name is required.",
    );

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("still lets an optional field be cleared", async () => {
    const user = userEvent.setup();
    const onActiveChange = vi.fn();
    renderName(onActiveChange, []);

    await user.click(screen.getByText("Poro"));
    await user.clear(screen.getByRole("textbox", { name: "Name" }));
    await user.keyboard("{Enter}");

    expect(onActiveChange).toHaveBeenCalledWith("name", null);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("CandidateSpreadsheet rarity icon", () => {
  const rarityField: FieldDef = {
    key: "rarity",
    label: "Rarity",
    labeledOptions: [{ value: "epic", label: "Epic" }],
    iconCategory: "rarities",
  };

  it("renders the rarity badge icon before the label in the active cell", () => {
    render(
      <CandidateSpreadsheet
        fields={[rarityField]}
        activeRow={{ rarity: "epic" }}
        candidateRows={[]}
      />,
    );

    const activeCell = screen.getAllByRole("cell").at(1) as HTMLElement;
    const icon = activeCell.querySelector("img");
    expect(icon?.getAttribute("src")).toBe("/images/rarities/epic-28x28.webp");
    expect(within(activeCell).getByText("Epic")).toBeDefined();
  });
});

describe("CandidateSpreadsheet submitter attribution", () => {
  const nameField: FieldDef = { key: "name", label: "Name" };

  const cardRow = { id: "cc1", provider: "usersubmission", name: "Yasuo", checkedAt: null };

  it("titles a user-submission column with the submitter", () => {
    render(
      <CandidateSpreadsheet
        fields={[nameField]}
        activeRow={null}
        candidateRows={[cardRow as never]}
        submitters={{ cc1: { userId: "u1", name: "tempest_fox", note: null } }}
      />,
    );

    expect(screen.getByText("tempest_fox")).toBeDefined();
  });

  it("renders no attribution for a column with no submitter", () => {
    render(
      <CandidateSpreadsheet
        fields={[nameField]}
        activeRow={null}
        candidateRows={[{ ...cardRow, provider: "gallery" } as never]}
        submitters={{}}
      />,
    );

    expect(screen.queryByText(/^by /u)).toBeNull();
    expect(screen.queryByRole("button", { name: "Show submission note" })).toBeNull();
  });

  it("keeps the note behind the message icon until it is clicked", async () => {
    const user = userEvent.setup();
    render(
      <CandidateSpreadsheet
        fields={[nameField]}
        activeRow={null}
        candidateRows={[cardRow as never]}
        submitters={{ cc1: { userId: "u1", name: "tempest_fox", note: "Energy is 3, not 4." } }}
      />,
    );

    expect(screen.queryByText("Energy is 3, not 4.")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Show submission note" }));

    expect(screen.getByText("Energy is 3, not 4.")).toBeDefined();
  });

  it("offers no note popover when the submitter left none", () => {
    render(
      <CandidateSpreadsheet
        fields={[nameField]}
        activeRow={null}
        candidateRows={[cardRow as never]}
        submitters={{ cc1: { userId: "u1", name: "tempest_fox", note: null } }}
      />,
    );

    expect(screen.queryByRole("button", { name: "Show submission note" })).toBeNull();
  });

  it("titles a printing row's column through its parent card's submitter", () => {
    const printingRow = {
      id: "cp1",
      candidateCardId: "cc1",
      shortCode: "OGN-001",
      checkedAt: null,
    };

    render(
      <CandidateSpreadsheet
        fields={[nameField]}
        activeRow={null}
        candidateRows={[printingRow as never]}
        providerLabels={{ cc1: "usersubmission" }}
        submitters={{ cc1: { userId: "u1", name: "ionia_main", note: null } }}
      />,
    );

    expect(screen.getByText("ionia_main")).toBeDefined();
  });
});

describe("candidateCardFieldDefs", () => {
  it("marks the numeric card fields as number so typed values are coerced", () => {
    const orders = { superTypes: [], cardTypes: [], domains: [] } as unknown as EnumOrders;
    const labels = { superTypes: {}, cardTypes: {}, domains: {} } as unknown as EnumLabels;
    const byKey = new Map(candidateCardFieldDefs(orders, labels).map((f) => [f.key, f]));
    for (const key of ["energy", "power", "might", "mightBonus"] as const) {
      expect(byKey.get(key)?.type).toBe("number");
    }
  });

  it("omits the two text keys the accept-field endpoint cannot write", () => {
    const orders = { superTypes: [], cardTypes: [], domains: [] } as unknown as EnumOrders;
    const labels = { superTypes: {}, cardTypes: {}, domains: {} } as unknown as EnumLabels;
    const keys = candidateCardFieldDefs(orders, labels).map((f) => f.key);

    expect(keys).not.toContain("rulesText");
    expect(keys).not.toContain("effectText");
    for (const key of keys) {
      expect(key === "externalId" || key === "extraData" || isAcceptCardField(key)).toBe(true);
    }
  });
});

describe("buildNewCardFields", () => {
  it("adds the provider text columns back, right after domains", () => {
    const orders = { superTypes: [], cardTypes: [], domains: [] } as unknown as EnumOrders;
    const labels = { superTypes: {}, cardTypes: {}, domains: {} } as unknown as EnumLabels;
    const keys = buildNewCardFields(orders, labels).map((f) => f.key);

    expect(keys.indexOf("rulesText")).toBe(keys.indexOf("domains") + 1);
    expect(keys.indexOf("effectText")).toBe(keys.indexOf("domains") + 2);
  });
});

describe("CandidateSpreadsheet foreign row shapes", () => {
  interface MetaLikeRow {
    id: string;
    checkedAt: string | null;
    name: string;
    eventDate: string;
  }

  const metaFields: FieldDef[] = [
    { key: "name", label: "Name" },
    { key: "eventDate", label: "Date" },
  ];

  const metaRow: MetaLikeRow = {
    id: "abcdef1234567890",
    checkedAt: null,
    name: "Summoner Skirmish Berlin",
    eventDate: "2026-08-01",
  };

  it("reads a row that carries neither a provider nor a parent card id", () => {
    render(<CandidateSpreadsheet fields={metaFields} activeRow={null} candidateRows={[metaRow]} />);

    expect(screen.getByText("provider-abcdef12")).toBeDefined();
    expect(screen.getByText("Summoner Skirmish Berlin")).toBeDefined();
    expect(screen.getByText("2026-08-01")).toBeDefined();
  });

  it("heads the column with the row's own provider when it has one", () => {
    render(
      <CandidateSpreadsheet
        fields={metaFields}
        activeRow={null}
        candidateRows={[{ ...metaRow, provider: "uvsgames" }]}
      />,
    );

    expect(screen.getByText("uvsgames")).toBeDefined();
    expect(screen.queryByText(/^provider-/u)).toBeNull();
  });

  it("resolves a parentless row's submitter by its own id", () => {
    render(
      <CandidateSpreadsheet
        fields={metaFields}
        activeRow={null}
        candidateRows={[metaRow]}
        submitters={{ [metaRow.id]: { userId: "u1", name: "shurima_main", note: null } }}
      />,
    );

    expect(screen.getByText("by shurima_main")).toBeDefined();
  });

  it("hands the row back to columnClassName with its own type", () => {
    const columnClassName = vi.fn((row: MetaLikeRow) => `col-${row.eventDate}`);

    render(
      <CandidateSpreadsheet
        fields={metaFields}
        activeRow={null}
        candidateRows={[metaRow]}
        columnClassName={columnClassName}
      />,
    );

    expect(columnClassName).toHaveBeenCalledWith(metaRow);
    expect(screen.getByRole("columnheader", { name: /provider-abcdef12/u }).className).toContain(
      "col-2026-08-01",
    );
  });

  it("still marks a reviewed row as checked", () => {
    render(
      <CandidateSpreadsheet
        fields={metaFields}
        activeRow={null}
        candidateRows={[{ ...metaRow, checkedAt: "2026-08-02T10:00:00.000Z" }]}
        onUncheck={vi.fn()}
      />,
    );

    expect(screen.getByRole("columnheader", { name: /provider-abcdef12/u }).className).toContain(
      "opacity-50",
    );
  });
});

describe("CandidateSpreadsheet agreed-fields fold", () => {
  const agreedField: FieldDef = { key: "artist", label: "Artist" };
  const rows = [
    { id: "cp1", artist: "Zoya", checkedAt: null, provider: "tacter" },
  ] as unknown as CandidatePrintingResponse[];

  it("folds on its own when no caller drives it", async () => {
    const user = userEvent.setup();

    render(
      <CandidateSpreadsheet
        fields={[agreedField]}
        activeRow={{ artist: "Zoya" }}
        candidateRows={rows}
      />,
    );

    expect(screen.queryByText("Artist")).toBeNull();
    await user.click(screen.getByText("1 field everyone agrees on"));
    expect(screen.getByText("Artist")).toBeTruthy();
  });

  it("takes the fold from the caller and reports the toggle back", async () => {
    const user = userEvent.setup();
    const onAgreedFieldsFoldedChange = vi.fn();

    render(
      <CandidateSpreadsheet
        fields={[agreedField]}
        activeRow={{ artist: "Zoya" }}
        candidateRows={rows}
        agreedFieldsFolded={false}
        onAgreedFieldsFoldedChange={onAgreedFieldsFoldedChange}
      />,
    );

    expect(screen.getByText("Artist")).toBeTruthy();

    await user.click(screen.getByText("Hide"));

    expect(onAgreedFieldsFoldedChange).toHaveBeenCalledWith(true);
    expect(screen.getByText("Artist")).toBeTruthy();
  });
});

describe("CandidateSpreadsheet focus field", () => {
  const nameField: FieldDef = { key: "name", label: "Name" };
  const flavorField: FieldDef = { key: "flavorText", label: "Flavor", collapsible: true };

  it("unfolds the agreed rows and scrolls to the focused field once they render", () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;

    render(
      <CandidateSpreadsheet
        fields={[nameField, flavorField]}
        activeRow={{ name: "Fury Rune", flavorText: "Burn bright." }}
        candidateRows={[]}
        focusField="flavorText"
      />,
    );

    expect(screen.getByText("Flavor")).toBeInTheDocument();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toHaveAttribute("data-field-key", "flavorText");
  });

  it("keeps the agreed rows folded without a focused field", () => {
    render(
      <CandidateSpreadsheet
        fields={[nameField, flavorField]}
        activeRow={{ name: "Fury Rune", flavorText: "Burn bright." }}
        candidateRows={[]}
      />,
    );

    expect(screen.queryByText("Flavor")).toBeNull();
  });
});
