import { labelMap } from "@openrift/shared/enum-label";
import type { AvailableFilters } from "@openrift/shared/filters-available";
import type { FilterCounts } from "@openrift/shared/filters-counts";
import { PREFERENCE_DEFAULTS } from "@openrift/shared/types/api/preferences";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const {
  mockUseFilterValues,
  mockUseFilterActions,
  mockUseDisplayStore,
  mockUseEnumOrders,
  mockUseLanguageLabels,
  mockUseCustomTagList,
} = vi.hoisted(() => ({
  mockUseFilterValues: vi.fn(),
  mockUseFilterActions: vi.fn(),
  mockUseDisplayStore: vi.fn(),
  mockUseEnumOrders: vi.fn(),
  mockUseLanguageLabels: vi.fn(),
  mockUseCustomTagList: vi.fn(),
}));

vi.mock("@/features/cards/hooks/use-card-filters", () => ({
  useFilterValues: mockUseFilterValues,
  useFilterActions: mockUseFilterActions,
}));

vi.mock("@/stores/display-store", () => ({
  useDisplayStore: mockUseDisplayStore,
}));

vi.mock("@/hooks/use-enums", () => ({
  useEnumOrders: mockUseEnumOrders,
  useLanguageLabels: mockUseLanguageLabels,
  useCustomTagList: mockUseCustomTagList,
  useTagCategories: () => ({ categories: [], categoryByTag: new Map() }),
}));

import { FilterMoreMenu } from "./filter-more-menu";

const DEFAULT_TOP = new Set(PREFERENCE_DEFAULTS.topLevelFilters);
const WITHOUT_VARIANT = new Set(
  PREFERENCE_DEFAULTS.topLevelFilters.filter((key) => key !== "variant"),
);

function makeAvailable(overrides: Partial<AvailableFilters> = {}): AvailableFilters {
  return {
    sets: [],
    supplementalSets: new Set(),
    domains: [],
    types: [],
    superTypes: [],
    rarities: [],
    artVariants: [],
    finishes: [],
    cardSizes: [],
    hasSigned: false,
    hasOvernumbered: false,
    hasNonStandard: false,
    hasBanned: false,
    hasErrata: false,
    hasNoImage: false,
    keywords: [],
    tags: [],
    hasNullEnergy: false,
    hasNullMight: false,
    hasNullPower: false,
    markers: [],
    distributionChannels: [],
    energy: { min: 1, max: 7 },
    might: { min: 1, max: 7 },
    power: { min: 1, max: 7 },
    price: { min: 0, max: 0 },
    ...overrides,
  };
}

function makeFilterCounts(
  dimensionOverrides: Partial<Pick<FilterCounts, "markers" | "channels">> = {},
): FilterCounts {
  return {
    sets: new Map(),
    languages: new Map(),
    domains: new Map(),
    types: new Map(),
    superTypes: new Map(),
    rarities: new Map(),
    artVariants: new Map(),
    finishes: new Map(),
    cardSizes: new Map(),
    markers: dimensionOverrides.markers ?? new Map(),
    channels: dimensionOverrides.channels ?? new Map(),
    keywords: new Map(),
    tags: new Map(),
    flags: { signed: 0, overnumbered: 0, banned: 0, errata: 0, noImage: 0, standard: 0 },
    presence: {
      markers: { any: 3, none: 0 },
      superTypes: { any: 0, none: 0 },
      customTags: { any: 0, none: 0 },
      distributionChannels: { any: 0, none: 0 },
      keywords: { any: 0, none: 0 },
      tags: { any: 0, none: 0 },
    },
    ranges: {
      energy: { min: 1, max: 7, hasNullStat: false },
      might: { min: 1, max: 7, hasNullStat: false },
      power: { min: 1, max: 7, hasNullStat: false },
      price: { min: 0, max: 1000 },
    },
  };
}

interface MoreFilterState {
  markers: string[];
  channels: string[];
  customTags: string[];
  keywords: string[];
  tags: string[];
  cardSizes: string[];
  owned: string[];
  markersEx: string[];
  channelsEx: string[];
  customTagsEx: string[];
  keywordsEx: string[];
  tagsEx: string[];
  markersPresence: "any" | "none" | null;
  superTypesPresence: "any" | "none" | null;
  customTagsPresence: "any" | "none" | null;
  channelsPresence: "any" | "none" | null;
  keywordsPresence: "any" | "none" | null;
  tagsPresence: "any" | "none" | null;
  signed: boolean | null;
  banned: boolean | null;
  errata: boolean | null;
  standard: boolean | null;
  conditions: string[];
  graded: boolean | null;
  rarities: string[];
}

function setupHooks(filterStateOverrides: Partial<MoreFilterState> = {}) {
  const actions = {
    toggleArrayFilter: vi.fn(),
    setArrayFilter: vi.fn(),
    toggleSigned: vi.fn(),
    cyclePresence: vi.fn(),
    toggleBanned: vi.fn(),
    toggleErrata: vi.fn(),
    toggleNoImage: vi.fn(),
    toggleStandard: vi.fn(),
    toggleAltered: vi.fn(),
    toggleProxy: vi.fn(),
    toggleGraded: vi.fn(),
  };
  mockUseFilterValues.mockReturnValue({
    ranges: {
      energy: { min: null, max: null },
      might: { min: null, max: null },
      power: { min: null, max: null },
      price: { min: null, max: null },
    },
    filterState: {
      languages: [],
      languagesEx: [],
      sets: [],
      setsEx: [],
      domains: [],
      domainsEx: [],
      rarities: [],
      raritiesEx: [],
      types: [],
      typesEx: [],
      superTypes: [],
      superTypesEx: [],
      artVariants: [],
      artVariantsEx: [],
      finishes: [],
      finishesEx: [],
      energyMin: null,
      energyMax: null,
      mightMin: null,
      mightMax: null,
      powerMin: null,
      powerMax: null,
      markers: [],
      channels: [],
      customTags: [],
      keywords: [],
      tags: [],
      cardSizes: [],
      owned: [],
      entrySource: [],
      conditions: [],
      altered: null,
      proxy: null,
      graded: null,
      markersEx: [],
      channelsEx: [],
      customTagsEx: [],
      keywordsEx: [],
      tagsEx: [],
      markersPresence: null,
      superTypesPresence: null,
      customTagsPresence: null,
      channelsPresence: null,
      keywordsPresence: null,
      tagsPresence: null,
      signed: null,
      overnumbered: null,
      banned: null,
      errata: null,
      noImage: null,
      standard: null,
      priceMin: null,
      priceMax: null,
      ownedCountMin: null,
      ownedCountMax: null,
      ...filterStateOverrides,
    },
  });
  mockUseFilterActions.mockReturnValue({
    ...actions,
    setRange: vi.fn(),
    setOwnedCountRange: vi.fn(),
  });
  mockUseEnumOrders.mockReturnValue({ labels: {} });
  mockUseLanguageLabels.mockReturnValue({});
  mockUseCustomTagList.mockReturnValue({ byCategory: new Map(), all: [] });
  mockUseDisplayStore.mockImplementation(
    (selector: (state: { marketplaceOrder: string[] }) => unknown) =>
      selector({ marketplaceOrder: ["cardtrader"] }),
  );
  return actions;
}

describe("FilterMoreMenu", () => {
  afterEach(() => {
    mockUseFilterValues.mockReset();
    mockUseFilterActions.mockReset();
    mockUseEnumOrders.mockReset();
    mockUseLanguageLabels.mockReset();
    mockUseCustomTagList.mockReset();
    mockUseDisplayStore.mockReset();
  });

  it("renders nothing when no More content applies on the surface", () => {
    setupHooks();
    const { container } = render(
      <FilterMoreMenu
        availableFilters={makeAvailable()}
        hiddenSections={new Set(["owned"])}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows just the label on the trigger when nothing is active", () => {
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ hasSigned: true })}
        activeCount={0}
        topLevelUnits={WITHOUT_VARIANT}
      />,
    );
    const trigger = screen.getByRole("button", { name: "More" });
    expect(trigger.textContent).not.toContain("(");
  });

  it("surfaces the active count in the label and accessible name", () => {
    setupHooks({ markers: ["foil"], owned: ["full"] });
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ hasSigned: true })}
        activeCount={2}
        topLevelUnits={WITHOUT_VARIANT}
      />,
    );
    expect(screen.getByRole("button", { name: "More, 2 selected" })).toHaveTextContent("(2)");
  });

  it("reflects the single active entry by name on the trigger", () => {
    setupHooks({ markers: ["foil"] });
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({
          markers: [{ id: "marker-foil", slug: "foil", label: "Foil", description: "" }],
        })}
        filterCounts={makeFilterCounts()}
        activeCount={1}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    const trigger = screen.getByRole("button", { name: "More filters: Foil" });
    expect(trigger).toHaveTextContent("Foil");
    expect(trigger.textContent).not.toContain("More");
    expect(trigger.textContent).not.toContain("(");
  });

  it("reveals the flag items and dimension rows when opened", async () => {
    const user = userEvent.setup();
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({
          hasSigned: true,
          markers: [{ id: "marker-foil", slug: "foil", label: "Foil", description: "" }],
        })}
        filterCounts={makeFilterCounts()}
        activeCount={0}
        topLevelUnits={WITHOUT_VARIANT}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(await screen.findByRole("menuitem", { name: /Signed/u })).toBeInTheDocument();
    expect(screen.getByText("Markers")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Owned" })).toBeInTheDocument();
    await user.click(screen.getByText("Markers"));
    expect(await screen.findByRole("option", { name: /Has any marker/u })).toBeInTheDocument();
  });

  it("shows faceted counts next to marker options in the combobox", async () => {
    const user = userEvent.setup();
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({
          markers: [{ id: "marker-foil", slug: "foil", label: "Foil", description: "" }],
        })}
        filterCounts={makeFilterCounts({ markers: new Map([["foil", 5]]) })}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(await screen.findByText("Markers"));
    expect(await screen.findByRole("option", { name: /Foil.*5/u })).toBeInTheDocument();
  });

  it("renders a long dimension as a searchable combobox row, not a submenu", async () => {
    const user = userEvent.setup();
    setupHooks();
    // 9 is past SEARCH_THRESHOLD, so this renders as a combobox, not a submenu.
    const channels = Array.from({ length: 9 }, (_, index) => ({
      id: `channel-${index}`,
      slug: `channel-${index}`,
      label: `Channel ${index}`,
      description: null,
      kind: "event" as const,
      parentId: null,
      childrenLabel: null,
    }));
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ distributionChannels: channels })}
        hiddenSections={new Set(["owned"])}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(await screen.findByText("Distribution Channels")).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /Distribution Channels/u }),
    ).not.toBeInTheDocument();
  });

  it("opens Owned in the same picker as the other rows, without a search field", async () => {
    const user = userEvent.setup();
    const actions = setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable()}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(await screen.findByRole("combobox", { name: "Owned" }));
    await user.click(await screen.findByRole("option", { name: /Full Playset/u }));
    expect(document.querySelector("[data-slot=input-group]")).toHaveClass("sr-only");
    expect(actions.setArrayFilter).toHaveBeenCalledWith("owned", expect.any(Array));
  });

  it("shows Proxy only when proxy copies are available and toggles it", async () => {
    const user = userEvent.setup();
    const actions = setupHooks();
    const { rerender } = render(
      <FilterMoreMenu
        availableFilters={makeAvailable({
          copies: { conditions: [], hasAltered: false, hasProxy: false, hasGraded: false },
        })}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("menuitem", { name: /Proxy/u })).toBeNull();
    await user.click(screen.getByRole("button", { name: "More" }));
    rerender(
      <FilterMoreMenu
        availableFilters={makeAvailable({
          copies: { conditions: [], hasAltered: false, hasProxy: true, hasGraded: false },
        })}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(await screen.findByRole("menuitem", { name: /Proxy/u }));
    expect(actions.toggleProxy).toHaveBeenCalledOnce();
  });

  it("offers the copy facets where the viewer's copies are loaded", async () => {
    const user = userEvent.setup();
    const actions = setupHooks();
    mockUseEnumOrders.mockReturnValue({
      labels: { conditions: labelMap([{ slug: "near-mint", label: "Near Mint" }]) },
    });
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({
          copies: {
            conditions: ["near-mint"],
            hasAltered: true,
            hasProxy: false,
            hasGraded: false,
          },
        })}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("menuitem", { name: /Graded/u })).toBeNull();
    await user.click(await screen.findByRole("menuitem", { name: /Altered/u }));
    expect(actions.toggleAltered).toHaveBeenCalledOnce();
    await user.click(await screen.findByRole("combobox", { name: "Condition" }));
    await user.click(await screen.findByRole("option", { name: /Near Mint/u }));
    expect(actions.setArrayFilter).toHaveBeenCalledWith("conditions", ["near-mint"]);
  });

  it("keeps active copy facets clearable after the last matching copy leaves", async () => {
    const user = userEvent.setup();
    const actions = setupHooks({ graded: true, conditions: ["near-mint"] });
    mockUseEnumOrders.mockReturnValue({
      labels: { conditions: labelMap([{ slug: "near-mint", label: "Near Mint" }]) },
    });
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({
          copies: { conditions: [], hasAltered: false, hasProxy: false, hasGraded: false },
        })}
        activeCount={2}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: /More/u }));
    expect(screen.queryByRole("menuitem", { name: /Altered/u })).toBeNull();
    await user.click(await screen.findByRole("menuitem", { name: /Graded/u }));
    expect(actions.toggleGraded).toHaveBeenCalledOnce();
    await user.click(await screen.findByRole("combobox", { name: /Near Mint/u }));
    await user.click(await screen.findByRole("option", { name: /Near Mint/u }));
    expect(actions.setArrayFilter).toHaveBeenCalledWith("conditions", []);
  });

  it("leaves the copy facets out without the viewer's copies", async () => {
    const user = userEvent.setup();
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ hasNoImage: true })}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("menuitem", { name: /Altered/u })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Condition" })).toBeNull();
  });

  it("cycles a folded presence flag when its combobox option is clicked", async () => {
    const user = userEvent.setup();
    const actions = setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ keywords: ["Shield"] })}
        filterCounts={makeFilterCounts()}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(await screen.findByText("Keywords"));
    await user.click(await screen.findByRole("option", { name: /Has any keyword/u }));
    expect(actions.cyclePresence).toHaveBeenCalledWith("keywords");
  });

  it("cycles marker presence from the Promo row when Promo is not top-level", async () => {
    const user = userEvent.setup();
    const actions = setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({
          markers: [{ id: "marker-foil", slug: "foil", label: "Foil", description: "" }],
        })}
        filterCounts={makeFilterCounts()}
        activeCount={0}
        topLevelUnits={new Set([...DEFAULT_TOP].filter((unit) => unit !== "promo"))}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(await screen.findByRole("menuitem", { name: /Promo.*3/u }));
    expect(actions.cyclePresence).toHaveBeenCalledWith("markers");
  });

  it("leaves Promo out of the menu while it sits in the top bar", async () => {
    const user = userEvent.setup();
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({
          markers: [{ id: "marker-foil", slug: "foil", label: "Foil", description: "" }],
        })}
        filterCounts={makeFilterCounts()}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await screen.findByText("Markers");
    expect(screen.queryByRole("menuitem", { name: /Promo/u })).not.toBeInTheDocument();
  });

  it("shows and cycles the Plain flag when non-plain printings exist (ADR-034)", async () => {
    const user = userEvent.setup();
    const actions = setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ hasNonStandard: true })}
        filterCounts={makeFilterCounts()}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(await screen.findByRole("menuitem", { name: /Plain/u }));
    expect(actions.toggleStandard).toHaveBeenCalledOnce();
  });

  it("shows and cycles the No image yet flag when a printing has no image", async () => {
    const user = userEvent.setup();
    const actions = setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ hasNoImage: true })}
        filterCounts={makeFilterCounts()}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(await screen.findByRole("menuitem", { name: /No image yet/u }));
    expect(actions.toggleNoImage).toHaveBeenCalledOnce();
  });

  it("hides the No image yet flag when every printing has an image", async () => {
    const user = userEvent.setup();
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ hasNoImage: false })}
        filterCounts={makeFilterCounts()}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await screen.findByRole("menu");
    expect(screen.queryByRole("menuitem", { name: /No image yet/u })).not.toBeInTheDocument();
  });

  it("hides the Plain flag when every printing is plain", async () => {
    const user = userEvent.setup();
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ hasNonStandard: false })}
        filterCounts={makeFilterCounts()}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await screen.findByRole("menu");
    expect(screen.queryByRole("menuitem", { name: /Plain/u })).not.toBeInTheDocument();
  });

  it("keeps the Signed flag out when the Variant unit is top level", async () => {
    const user = userEvent.setup();
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ hasSigned: true, hasBanned: true })}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(
      await screen.findByRole("menuitem", { name: "Banned in any format" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Signed" })).not.toBeInTheDocument();
  });

  it("hosts a demoted core dimension as a combobox row", async () => {
    const user = userEvent.setup();
    setupHooks();
    const withoutDomains = new Set(
      PREFERENCE_DEFAULTS.topLevelFilters.filter((key) => key !== "domains"),
    );
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ domains: ["fury"] })}
        activeCount={0}
        topLevelUnits={withoutDomains}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(await screen.findByText("Domain")).toBeInTheDocument();
  });

  it("labels a selected value whose option is gone in a demoted core row", async () => {
    const user = userEvent.setup();
    setupHooks({ rarities: ["epic"] });
    mockUseEnumOrders.mockReturnValue({
      labels: { rarities: labelMap([{ slug: "epic", label: "Epic" }]) },
    });
    const withoutRarities = new Set(
      PREFERENCE_DEFAULTS.topLevelFilters.filter((key) => key !== "rarities"),
    );
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable()}
        activeCount={1}
        topLevelUnits={withoutRarities}
      />,
    );
    await user.click(screen.getByRole("button", { name: /More/u }));
    expect(await screen.findByRole("combobox", { name: /Epic/u })).toBeInTheDocument();
  });

  it("keeps a promoted chip unit out of the menu", async () => {
    const user = userEvent.setup();
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({
          hasNonStandard: true,
          markers: [{ id: "marker-foil", slug: "foil", label: "Foil", description: "" }],
        })}
        activeCount={0}
        topLevelUnits={new Set([...PREFERENCE_DEFAULTS.topLevelFilters, "markers"])}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(await screen.findByRole("menuitem", { name: /Plain/u })).toBeInTheDocument();
    expect(screen.queryByText("Markers")).not.toBeInTheDocument();
  });

  it("renders the Price slider at the foot when priced cards exist", async () => {
    const user = userEvent.setup();
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ hasSigned: true, price: { min: 0, max: 1000 } })}
        filterCounts={makeFilterCounts()}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(await screen.findByText("Price")).toBeInTheDocument();
  });

  it("opens even with no discrete content when only the market sliders apply", async () => {
    const user = userEvent.setup();
    setupHooks();
    render(
      <FilterMoreMenu
        availableFilters={makeAvailable({ price: { min: 0, max: 1000 } })}
        hiddenSections={new Set(["owned"])}
        filterCounts={makeFilterCounts()}
        activeCount={0}
        topLevelUnits={DEFAULT_TOP}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(await screen.findByText("Price")).toBeInTheDocument();
  });
});
