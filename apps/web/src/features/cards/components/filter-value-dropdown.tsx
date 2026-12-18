import type { LabelMap } from "@openrift/shared/enum-label";
import { enumLabel } from "@openrift/shared/enum-label";
import type { AvailableFilters } from "@openrift/shared/filters-available";
import type { FilterCounts } from "@openrift/shared/filters-counts";
import type { PresenceDimension } from "@openrift/shared/types/search";

import type { MultiSelectComboboxProps } from "@/components/multi-select-combobox";
import { MultiSelectCombobox } from "@/components/multi-select-combobox";
import { useFilterActions, useFilterValues } from "@/features/cards/hooks/use-card-filters";
import { buildChannelBreadcrumbs } from "@/features/cards/lib/channel-breadcrumbs";
import { withSelectedValues } from "@/features/cards/lib/filter-dimensions";
import {
  presenceFlagCount,
  presenceLabel,
  presenceToFlagState,
} from "@/features/cards/lib/presence-filter";
import { useEnumOrders, useLanguageLabels } from "@/hooks/use-enums";
import { formatDomainFilterLabel } from "@/lib/domain";
import { bindSignedFilter } from "@/lib/filter-sign";
import { getFilterIconPath } from "@/lib/icons";
import { m } from "@/paraglide/messages.js";

interface DropdownContext {
  availableFilters: AvailableFilters;
  availableLanguages?: string[];
  setDisplayLabel?: (code: string) => string;
  filterCounts?: FilterCounts;
  filterState: ReturnType<typeof useFilterValues>["filterState"];
  actions: ReturnType<typeof useFilterActions>;
  labels: ReturnType<typeof useEnumOrders>["labels"];
  languageLabels: LabelMap;
  channelBreadcrumbs: ReadonlyMap<string, string>;
}

type DropdownSpec = Omit<MultiSelectComboboxProps, "triggerStyle" | "placeholder" | "fitContent">;

function presenceFlag(
  dimension: PresenceDimension,
  value: "any" | "none" | null,
  ctx: DropdownContext,
): NonNullable<MultiSelectComboboxProps["flags"]>[number] {
  const state = presenceToFlagState(value);
  return {
    label: presenceLabel(dimension),
    state,
    count: presenceFlagCount(ctx.filterCounts?.presence[dimension], state),
    onToggle: () => ctx.actions.cyclePresence(dimension),
  };
}

const DROPDOWNS: Record<string, (ctx: DropdownContext) => DropdownSpec> = {
  languages: (ctx) => ({
    label: m.cards_filter_unit_languages(),
    searchPlaceholder: m.cards_filter_search_languages(),
    emptyText: m.cards_filter_empty_languages(),
    options: withSelectedValues(
      ctx.availableLanguages ?? [],
      ctx.filterState.languages,
      ctx.filterState.languagesEx,
    ).map((value) => ({
      value,
      label: enumLabel(ctx.languageLabels, value),
    })),
    selected: ctx.filterState.languages,
    excluded: ctx.filterState.languagesEx,
    ...bindSignedFilter(
      ctx.actions,
      "languages",
      "languagesEx",
      ctx.filterState.languages,
      ctx.filterState.languagesEx,
    ),
    counts: ctx.filterCounts?.languages,
  }),
  sets: (ctx) => ({
    label: m.cards_filter_unit_sets_plural(),
    searchPlaceholder: m.cards_filter_search_sets(),
    emptyText: m.cards_filter_empty_sets(),
    options: withSelectedValues(
      ctx.availableFilters.sets,
      ctx.filterState.sets,
      ctx.filterState.setsEx,
    ).map((value) => {
      const name = ctx.setDisplayLabel?.(value) ?? value;
      return name === value ? { value, label: value } : { value, label: name, prefix: value };
    }),
    selected: ctx.filterState.sets,
    excluded: ctx.filterState.setsEx,
    ...bindSignedFilter(
      ctx.actions,
      "sets",
      "setsEx",
      ctx.filterState.sets,
      ctx.filterState.setsEx,
    ),
    counts: ctx.filterCounts?.sets,
    mutedOptions: ctx.availableFilters.supplementalSets,
  }),
  domains: (ctx) => ({
    label: m.cards_filter_unit_domains(),
    searchPlaceholder: m.cards_filter_search_domains(),
    emptyText: m.cards_filter_empty_domains(),
    options: withSelectedValues(
      ctx.availableFilters.domains,
      ctx.filterState.domains,
      ctx.filterState.domainsEx,
    ).map((value) => ({
      value,
      label: formatDomainFilterLabel(value, ctx.labels.domains),
    })),
    selected: ctx.filterState.domains,
    excluded: ctx.filterState.domainsEx,
    ...bindSignedFilter(
      ctx.actions,
      "domains",
      "domainsEx",
      ctx.filterState.domains,
      ctx.filterState.domainsEx,
    ),
    icon: (value) => getFilterIconPath("domains", value),
    counts: ctx.filterCounts?.domains,
  }),
  rarities: (ctx) => ({
    label: m.cards_filter_unit_rarities(),
    searchPlaceholder: m.cards_filter_search_rarities(),
    emptyText: m.cards_filter_empty_rarities(),
    options: withSelectedValues(
      ctx.availableFilters.rarities,
      ctx.filterState.rarities,
      ctx.filterState.raritiesEx,
    ).map((value) => ({
      value,
      label: enumLabel(ctx.labels.rarities, value),
    })),
    selected: ctx.filterState.rarities,
    excluded: ctx.filterState.raritiesEx,
    ...bindSignedFilter(
      ctx.actions,
      "rarities",
      "raritiesEx",
      ctx.filterState.rarities,
      ctx.filterState.raritiesEx,
    ),
    icon: (value) => getFilterIconPath("rarities", value),
    counts: ctx.filterCounts?.rarities,
  }),
  types: (ctx) => ({
    label: m.cards_filter_unit_types(),
    searchPlaceholder: m.cards_filter_search_types(),
    emptyText: m.cards_filter_empty_types(),
    options: withSelectedValues(
      ctx.availableFilters.types,
      ctx.filterState.types,
      ctx.filterState.typesEx,
    ).map((value) => ({
      value,
      label: enumLabel(ctx.labels.cardTypes, value),
    })),
    selected: ctx.filterState.types,
    excluded: ctx.filterState.typesEx,
    ...bindSignedFilter(
      ctx.actions,
      "types",
      "typesEx",
      ctx.filterState.types,
      ctx.filterState.typesEx,
    ),
    icon: (value) => getFilterIconPath("types", value),
    iconAfterLabel: true,
    counts: ctx.filterCounts?.types,
  }),
  superTypes: (ctx) => ({
    label: m.cards_filter_unit_super_types(),
    searchPlaceholder: m.cards_filter_search_super_types(),
    emptyText: m.cards_filter_empty_super_types(),
    options: withSelectedValues(
      ctx.availableFilters.superTypes,
      ctx.filterState.superTypes,
      ctx.filterState.superTypesEx,
    ).map((value) => ({
      value,
      label: enumLabel(ctx.labels.superTypes, value),
    })),
    selected: ctx.filterState.superTypes,
    excluded: ctx.filterState.superTypesEx,
    ...bindSignedFilter(
      ctx.actions,
      "superTypes",
      "superTypesEx",
      ctx.filterState.superTypes,
      ctx.filterState.superTypesEx,
    ),
    icon: (value) => getFilterIconPath("superTypes", value),
    iconAfterLabel: true,
    counts: ctx.filterCounts?.superTypes,
    anyCount: ctx.filterCounts?.presence.superTypes.any,
  }),
  markers: (ctx) => ({
    label: m.cards_filter_unit_markers(),
    searchPlaceholder: m.cards_filter_search_markers(),
    emptyText: m.cards_filter_empty_markers(),
    options: ctx.availableFilters.markers.map((marker) => ({
      value: marker.slug,
      label: marker.label,
    })),
    selected: ctx.filterState.markers,
    excluded: ctx.filterState.markersEx,
    ...bindSignedFilter(
      ctx.actions,
      "markers",
      "markersEx",
      ctx.filterState.markers,
      ctx.filterState.markersEx,
    ),
    counts: ctx.filterCounts?.markers,
    anyCount: ctx.filterCounts?.presence.markers.any,
    flagPosition: "top",
    flags: [presenceFlag("markers", ctx.filterState.markersPresence, ctx)],
  }),
  channels: (ctx) => ({
    label: m.cards_filter_unit_channels(),
    searchPlaceholder: m.cards_filter_search_channels(),
    emptyText: m.cards_filter_empty_channels(),
    options: ctx.availableFilters.distributionChannels.map((channel) => ({
      value: channel.slug,
      label: ctx.channelBreadcrumbs.get(channel.id) ?? channel.label,
    })),
    selected: ctx.filterState.channels,
    excluded: ctx.filterState.channelsEx,
    ...bindSignedFilter(
      ctx.actions,
      "channels",
      "channelsEx",
      ctx.filterState.channels,
      ctx.filterState.channelsEx,
    ),
    counts: ctx.filterCounts?.channels,
    anyCount: ctx.filterCounts?.presence.distributionChannels.any,
    flagPosition: "top",
    flags: [presenceFlag("distributionChannels", ctx.filterState.channelsPresence, ctx)],
  }),
  keywords: (ctx) => ({
    label: m.cards_filter_unit_keywords(),
    searchPlaceholder: m.cards_filter_search_keywords(),
    emptyText: m.cards_filter_empty_keywords(),
    options: ctx.availableFilters.keywords.map((keyword) => ({
      value: keyword,
      label: keyword,
    })),
    selected: ctx.filterState.keywords,
    excluded: ctx.filterState.keywordsEx,
    ...bindSignedFilter(
      ctx.actions,
      "keywords",
      "keywordsEx",
      ctx.filterState.keywords,
      ctx.filterState.keywordsEx,
    ),
    counts: ctx.filterCounts?.keywords,
    anyCount: ctx.filterCounts?.presence.keywords.any,
    flagPosition: "top",
    flags: [presenceFlag("keywords", ctx.filterState.keywordsPresence, ctx)],
  }),
};

export function FilterVariantDropdown({
  triggerStyle,
  availableFilters,
  filterCounts,
  showArtVariant,
  showFinish,
  showOvernumberedFlag,
  showSignedFlag,
  fitContent,
}: {
  triggerStyle: "chip" | "button" | "menu";
  availableFilters: AvailableFilters;
  filterCounts?: FilterCounts;
  showArtVariant: boolean;
  showFinish: boolean;
  showOvernumberedFlag: boolean;
  showSignedFlag: boolean;
  fitContent?: boolean;
}) {
  const { labels } = useEnumOrders();
  const { filterState } = useFilterValues();
  const actions = useFilterActions();
  const { toggleSigned, toggleOvernumbered } = actions;
  const finishBinding = bindSignedFilter(
    actions,
    "finishes",
    "finishesEx",
    filterState.finishes,
    filterState.finishesEx,
  );
  const artVariantBinding = bindSignedFilter(
    actions,
    "artVariants",
    "artVariantsEx",
    filterState.artVariants,
    filterState.artVariantsEx,
  );
  const artVariantOptions = withSelectedValues(
    availableFilters.artVariants,
    filterState.artVariants,
    filterState.artVariantsEx,
  ).map((value) => ({
    value,
    label: enumLabel(labels.artVariants, value),
  }));
  const finishOptions = withSelectedValues(
    availableFilters.finishes,
    filterState.finishes,
    filterState.finishesEx,
  ).map((value) => ({
    value,
    label: enumLabel(labels.finishes, value),
  }));
  const both = showArtVariant && showFinish;
  const primaryIsArt = showArtVariant;
  const groups = both
    ? [
        {
          label: m.cards_filter_label_finish(),
          options: finishOptions,
          included: filterState.finishes,
          excluded: filterState.finishesEx,
          ...finishBinding,
          counts: filterCounts?.finishes,
        },
      ]
    : [];
  const overnumberedFlag = {
    label: m.cards_filter_flag_overnumbered(),
    state: filterState.overnumbered,
    count: filterCounts?.flags.overnumbered,
    onToggle: toggleOvernumbered,
  };
  const signedFlag = {
    label: m.cards_filter_flag_signed(),
    state: filterState.signed,
    count: filterCounts?.flags.signed,
    onToggle: toggleSigned,
  };
  const flags = [
    ...(showOvernumberedFlag ? [overnumberedFlag] : []),
    ...(showSignedFlag ? [signedFlag] : []),
  ];
  return (
    <MultiSelectCombobox
      triggerStyle={triggerStyle}
      label={
        both
          ? m.cards_filter_unit_variant()
          : showArtVariant
            ? m.cards_filter_label_art_variant()
            : m.cards_filter_label_finish()
      }
      searchPlaceholder={both ? m.cards_filter_search_variants() : m.cards_filter_search_generic()}
      emptyText={both ? m.cards_filter_empty_variants() : m.cards_filter_empty_generic()}
      primaryLabel={both ? m.cards_filter_label_art_variant() : undefined}
      options={primaryIsArt ? artVariantOptions : finishOptions}
      selected={primaryIsArt ? filterState.artVariants : filterState.finishes}
      excluded={primaryIsArt ? filterState.artVariantsEx : filterState.finishesEx}
      {...(primaryIsArt ? artVariantBinding : finishBinding)}
      counts={primaryIsArt ? filterCounts?.artVariants : filterCounts?.finishes}
      groups={groups}
      flags={flags}
      fitContent={fitContent}
    />
  );
}

/**
 * Must stay a component: a spread props object is a fresh value every render,
 * so React Compiler could never cache the element.
 */
export function FilterValueDropdown({
  dimension,
  triggerStyle,
  placeholder,
  availableFilters,
  availableLanguages,
  setDisplayLabel,
  filterCounts,
}: {
  /** A key of {@link DROPDOWNS} (also a `FILTER_DIMENSIONS` key). */
  dimension: string;
  triggerStyle: "chip" | "button" | "menu";
  /** Text shown in the trigger when empty; omitted for self-labelling chips/menu rows. */
  placeholder?: string;
  availableFilters: AvailableFilters;
  availableLanguages?: string[];
  setDisplayLabel?: (code: string) => string;
  filterCounts?: FilterCounts;
}) {
  const { labels } = useEnumOrders();
  const languageLabels = useLanguageLabels();
  const { filterState } = useFilterValues();
  const actions = useFilterActions();
  const channelBreadcrumbs = buildChannelBreadcrumbs(availableFilters.distributionChannels);
  const build = DROPDOWNS[dimension];
  if (!build) {
    throw new Error(`No filter dropdown defined for dimension: ${dimension}`);
  }
  const spec = build({
    availableFilters,
    availableLanguages,
    setDisplayLabel,
    filterCounts,
    filterState,
    actions,
    labels,
    languageLabels,
    channelBreadcrumbs,
  });
  return <MultiSelectCombobox {...spec} triggerStyle={triggerStyle} placeholder={placeholder} />;
}
