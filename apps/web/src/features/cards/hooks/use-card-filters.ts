import type { SearchOrder } from "@openrift/shared/search-query/keys";
import { resolveDirection } from "@openrift/shared/search-query/keys";
import { parseSearchQuery } from "@openrift/shared/search-query/parse";
import type {
  ArtVariant,
  CardSize,
  CardType,
  Domain,
  Finish,
  Rarity,
  SuperType,
} from "@openrift/shared/types/enums";
import type {
  GroupByField,
  PresenceDimension,
  PresenceState,
  RangeKey,
  SortDirection,
  SortOption,
} from "@openrift/shared/types/search";
import { useRouter } from "@tanstack/react-router";
import { use } from "react";

import { useFilterSearch } from "@/features/cards/hooks/use-filter-search";
import type { ArrayFilterParam } from "@/features/cards/lib/filter-dimensions";
import {
  ARRAY_PARAM_PRESENCE,
  CLEARABLE_FILTER_PARAMS,
  hasActiveParam,
  KEPT_FILTER_PARAMS,
  PRESENCE_PARAMS,
  PRESENCE_VALUE_PARAMS,
  toFilterState,
} from "@/features/cards/lib/filter-dimensions";
import { effectiveGroupBy } from "@/features/cards/lib/group-by-field";
import { QueryFilterContext } from "@/features/cards/lib/query-filter-context";
import { absorbQueryFilters, showQueryFilters } from "@/features/cards/lib/query-filters";
import type { FilterSearch, OwnedBucket } from "@/features/cards/lib/search-schemas";
import { useSurfaceViewDefaults, useViewPrefsWriter } from "@/hooks/use-view-prefs";
import { trackEvent } from "@/lib/analytics";
import type { FilterSign, SignedValues } from "@/lib/filter-sign";
import { flipSignedValues, toggleSignedValue } from "@/lib/filter-sign";
import { useDisplayStore } from "@/stores/display-store";
import { useSelectionStore } from "@/stores/selection-store";

const CLEAR_ALL_PATCH = Object.fromEntries(
  [...CLEARABLE_FILTER_PARAMS, "sort", "sortDir"].map((param) => [param, undefined]),
) as Partial<FilterSearch>;

/** With a card selected the grid scrolls to the selection itself; a reset to the top would undo it. */
function resetsScroll(): boolean {
  return useSelectionStore.getState().selectedCard === null;
}

/**
 * Read-only filter/sort/view state from URL params. Prefer this over
 * `useFilterActions` when only reading: it skips subscribing to the setters.
 */
export function useFilterValues() {
  const raw = useFilterSearch();
  const defaultView = useDisplayStore((s) => s.defaultCardView);
  const viewDefaults = useSurfaceViewDefaults();
  const filterState = toFilterState(
    raw,
    defaultView,
    viewDefaults.sort,
    viewDefaults.sortDir,
    viewDefaults.groupBy,
    viewDefaults.groupDir,
  );
  const queryFilterOptions = use(QueryFilterContext);
  const shownQuery = showQueryFilters(raw, queryFilterOptions);
  const shownState = toFilterState(
    shownQuery.search,
    defaultView,
    viewDefaults.sort,
    viewDefaults.sortDir,
    viewDefaults.groupBy,
    viewDefaults.groupDir,
  );

  // Built inline, not via a helper: passing the whole filterState object into
  // a helper call makes React Compiler treat it as maybe-mutated, which stops
  // memoization here and re-mints `filters` (and downstream state) every render.
  const presence: Partial<Record<PresenceDimension, PresenceState>> = {};
  if (filterState.markersPresence) {
    presence.markers = filterState.markersPresence;
  }
  if (filterState.superTypesPresence) {
    presence.superTypes = filterState.superTypesPresence;
  }
  if (filterState.customTagsPresence) {
    presence.customTags = filterState.customTagsPresence;
  }
  if (filterState.channelsPresence) {
    presence.distributionChannels = filterState.channelsPresence;
  }
  if (filterState.keywordsPresence) {
    presence.keywords = filterState.keywordsPresence;
  }
  if (filterState.tagsPresence) {
    presence.tags = filterState.tagsPresence;
  }

  const filters = {
    search: filterState.search,
    sets: filterState.sets,
    languages: filterState.languages,
    rarities: filterState.rarities as Rarity[],
    types: filterState.types as CardType[],
    superTypes: filterState.superTypes as SuperType[],
    domains: filterState.domains as Domain[],
    artVariants: filterState.artVariants as ArtVariant[],
    finishes: filterState.finishes as Finish[],
    cardSizes: filterState.cardSizes as CardSize[],
    ownedFilter: filterState.owned as OwnedBucket[],
    ownedCountMin: filterState.ownedCountMin,
    ownedCountMax: filterState.ownedCountMax,
    copyFacets: {
      conditions: filterState.conditions,
      altered: filterState.altered,
      proxy: filterState.proxy,
      graded: filterState.graded,
    },
    isSigned: filterState.signed ?? null,
    isOvernumbered: filterState.overnumbered ?? null,
    presence,
    markerSlugs: filterState.markers,
    distributionChannelSlugs: filterState.channels,
    customTagSlugs: filterState.customTags,
    keywords: filterState.keywords,
    tags: filterState.tags,
    isBanned: filterState.banned ?? null,
    hasErrata: filterState.errata ?? null,
    hasNoImage: filterState.noImage ?? null,
    setsExclude: filterState.setsEx,
    languagesExclude: filterState.languagesEx,
    raritiesExclude: filterState.raritiesEx as Rarity[],
    typesExclude: filterState.typesEx as CardType[],
    superTypesExclude: filterState.superTypesEx as SuperType[],
    domainsExclude: filterState.domainsEx as Domain[],
    artVariantsExclude: filterState.artVariantsEx as ArtVariant[],
    finishesExclude: filterState.finishesEx as Finish[],
    markerSlugsExclude: filterState.markersEx,
    distributionChannelSlugsExclude: filterState.channelsEx,
    customTagSlugsExclude: filterState.customTagsEx,
    keywordsExclude: filterState.keywordsEx,
    tagsExclude: filterState.tagsEx,
    isStandard: filterState.standard ?? null,
    energy: { min: filterState.energyMin, max: filterState.energyMax },
    might: { min: filterState.mightMin, max: filterState.mightMax },
    power: { min: filterState.powerMin, max: filterState.powerMax },
    price: { min: filterState.priceMin, max: filterState.priceMax },
  };

  const ranges: Record<RangeKey, { min: number | null; max: number | null }> = {
    energy: { min: shownState.energyMin, max: shownState.energyMax },
    might: { min: shownState.mightMin, max: shownState.mightMax },
    power: { min: shownState.powerMin, max: shownState.powerMax },
    price: { min: shownState.priceMin, max: shownState.priceMax },
  };

  const directives = parseSearchQuery(filterState.search).directives;
  const sortBy: SearchOrder = directives.order ?? (filterState.sort as SortOption);
  const sortDir: SortDirection =
    directives.order === undefined && directives.direction === undefined
      ? (filterState.sortDir as SortDirection)
      : resolveDirection(sortBy, directives.direction);
  // The grid has no per-illustration view; unique:art shows every printing.
  const view = (
    directives.unique === "cards"
      ? "cards"
      : directives.unique === "prints" || directives.unique === "art"
        ? "printings"
        : filterState.view
  ) as "cards" | "printings" | "copies";
  const groupBy = effectiveGroupBy(view, filterState.groupBy as GroupByField);
  const groupDir = filterState.groupDir as SortDirection;

  // Language survives clearAllFilters, so it counts as active but not clearable.
  const hasClearableFilters = hasActiveParam(raw, CLEARABLE_FILTER_PARAMS);
  const hasActiveFilters = hasClearableFilters || hasActiveParam(raw, KEPT_FILTER_PARAMS);

  return {
    filters,
    ranges,
    sortBy,
    sortDir,
    view,
    groupBy,
    groupDir,
    hasActiveFilters,
    hasClearableFilters,
    filterState: shownState,
    queryFilterSpans: shownQuery.spans,
  };
}

/**
 * Setter / action functions for filter state. Uses `navigate`'s `prev`
 * callback so rapid clicks stay correct without a pending-state workaround.
 */
export function useFilterActions() {
  const raw = useFilterSearch();
  const defaultView = useDisplayStore((s) => s.defaultCardView);
  const viewDefaults = useSurfaceViewDefaults();
  const viewPrefs = useViewPrefsWriter();
  const router = useRouter();
  const queryFilterOptions = use(QueryFilterContext);

  const updateSearch = (patch: Partial<FilterSearch>) => {
    void router.navigate({
      to: ".",
      resetScroll: resetsScroll(),
      search: (prev) =>
        Object.fromEntries(
          Object.entries({
            ...absorbQueryFilters(prev, Object.keys(patch), queryFilterOptions),
            ...patch,
          }).filter(([, v]) => v !== undefined),
        ),
    });
  };

  /** The cards page shows default languages before the URL names any; a language edit starts from those. */
  const withShownLanguages = <T extends { languages?: string[] }>(
    latest: T,
    ...keys: ArrayFilterParam[]
  ): T =>
    keys.includes("languages") && latest.languages === undefined && raw.languages !== undefined
      ? { ...latest, languages: raw.languages }
      : latest;

  const clearAllFilters = () => {
    updateSearch(CLEAR_ALL_PATCH);
  };

  const setSearch = (search: string) => {
    updateSearch({ q: search || undefined });
  };

  const toggleArrayFilter = (key: ArrayFilterParam, value: string) => {
    trackEvent("filter-apply", { type: key });
    void router.navigate({
      to: ".",
      resetScroll: resetsScroll(),
      search: (latest) => {
        const prev = absorbQueryFilters(withShownLanguages(latest, key), [key], queryFilterOptions);
        const current = (prev[key as keyof typeof prev] as string[] | undefined) ?? [];
        const next = current.includes(value)
          ? current.filter((v) => v !== value)
          : [...current, value];
        return Object.fromEntries(
          Object.entries({ ...prev, [key]: next.length > 0 ? next : undefined }).filter(
            ([, v]) => v !== undefined,
          ),
        );
      },
    });
  };

  const setArrayFilter = (key: ArrayFilterParam, values: string[]) => {
    trackEvent("filter-apply", { type: key });
    updateSearch({ [key]: values.length > 0 ? values : undefined });
  };

  const setArrayFilters = (updates: Partial<Record<ArrayFilterParam, string[]>>) => {
    const patch: Partial<FilterSearch> = {};
    for (const [key, values] of Object.entries(updates) as [ArrayFilterParam, string[]][]) {
      (patch as Record<string, unknown>)[key] = values.length > 0 ? values : undefined;
    }
    updateSearch(patch);
  };

  const editSignedFilter = (
    includeKey: ArrayFilterParam,
    excludeKey: ArrayFilterParam,
    edit: (included: string[], excluded: string[]) => SignedValues,
  ) => {
    trackEvent("filter-apply", { type: includeKey });
    void router.navigate({
      to: ".",
      resetScroll: resetsScroll(),
      search: (latest) => {
        const prev = absorbQueryFilters(
          withShownLanguages(latest, includeKey, excludeKey),
          [includeKey, excludeKey],
          queryFilterOptions,
        );
        const include = (prev[includeKey as keyof typeof prev] as string[] | undefined) ?? [];
        const exclude = (prev[excludeKey as keyof typeof prev] as string[] | undefined) ?? [];
        const { included: nextInclude, excluded: nextExclude } = edit(include, exclude);
        // Naming a value clears a lingering "none" presence for the dimension;
        // the two are contradictory.
        const presenceParam = ARRAY_PARAM_PRESENCE[includeKey];
        const clearNone =
          presenceParam &&
          (nextInclude.length > 0 || nextExclude.length > 0) &&
          prev[presenceParam] === "none"
            ? { [presenceParam]: undefined }
            : {};
        return Object.fromEntries(
          Object.entries({
            ...prev,
            [includeKey]: nextInclude.length > 0 ? nextInclude : undefined,
            [excludeKey]: nextExclude.length > 0 ? nextExclude : undefined,
            ...clearNone,
          }).filter(([, entry]) => entry !== undefined),
        );
      },
    });
  };

  const toggleSignedFilter = (
    includeKey: ArrayFilterParam,
    excludeKey: ArrayFilterParam,
    value: string,
    sign: FilterSign,
  ) =>
    editSignedFilter(includeKey, excludeKey, (included, excluded) =>
      toggleSignedValue(included, excluded, value, sign),
    );

  const flipSignedFilter = (includeKey: ArrayFilterParam, excludeKey: ArrayFilterParam) =>
    editSignedFilter(includeKey, excludeKey, flipSignedValues);

  const setRange = (key: RangeKey, min: number | null, max: number | null) => {
    trackEvent("filter-apply", { type: key });
    // React Compiler can't lower template-literal computed keys in an object
    // expression, which bails this whole hook from memoization; hoist to identifiers.
    const minKey = `${key}Min` as const;
    const maxKey = `${key}Max` as const;
    return updateSearch({
      [minKey]: min ?? undefined,
      [maxKey]: max ?? undefined,
    } as Partial<FilterSearch>);
  };

  const setRanges = (
    updates: Partial<Record<RangeKey, { min: number | null; max: number | null } | null>>,
  ) => {
    const patch: Partial<FilterSearch> = {};
    for (const [key, value] of Object.entries(updates) as [
      RangeKey,
      { min: number | null; max: number | null } | null,
    ][]) {
      const minKey = `${key}Min` as const;
      const maxKey = `${key}Max` as const;
      (patch as Record<string, unknown>)[minKey] = value?.min ?? undefined;
      (patch as Record<string, unknown>)[maxKey] = value?.max ?? undefined;
    }
    updateSearch(patch);
  };

  const setOwnedCountRange = (min: number | null, max: number | null) => {
    trackEvent("filter-apply", { type: "ownedCount" });
    updateSearch({
      ownedCountMin: min ?? undefined,
      ownedCountMax: max ?? undefined,
    });
  };

  const clearOwned = () => updateSearch({ owned: undefined });

  const toggleFlag = (
    key:
      | "signed"
      | "overnumbered"
      | "altered"
      | "proxy"
      | "graded"
      | "banned"
      | "errata"
      | "noImage"
      | "standard",
  ) => {
    trackEvent("filter-apply", { type: key });
    void router.navigate({
      to: ".",
      resetScroll: resetsScroll(),
      search: (latest) => {
        const prev = absorbQueryFilters(latest, [key], queryFilterOptions);
        const state = prev[key];
        return Object.fromEntries(
          Object.entries({
            ...prev,
            [key]: state === undefined ? true : state === true ? false : undefined,
          }).filter(([, entry]) => entry !== undefined),
        );
      },
    });
  };
  const toggleSigned = () => toggleFlag("signed");
  const toggleOvernumbered = () => toggleFlag("overnumbered");
  const toggleAltered = () => toggleFlag("altered");
  const toggleProxy = () => toggleFlag("proxy");
  const toggleGraded = () => toggleFlag("graded");
  const toggleBanned = () => toggleFlag("banned");
  const toggleErrata = () => toggleFlag("errata");
  const toggleNoImage = () => toggleFlag("noImage");
  const toggleStandard = () => toggleFlag("standard");
  const applyPresence = (dimension: PresenceDimension, next: PresenceState | undefined) => {
    const patch: Partial<FilterSearch> = { [PRESENCE_PARAMS[dimension]]: next };
    if (next === "none") {
      const valueParams = PRESENCE_VALUE_PARAMS[dimension];
      if (valueParams.include) {
        patch[valueParams.include] = undefined;
      }
      if (valueParams.exclude) {
        patch[valueParams.exclude] = undefined;
      }
    }
    updateSearch(patch);
  };
  const cyclePresence = (dimension: PresenceDimension) => {
    trackEvent("filter-apply", { type: "presence" });
    const current = showQueryFilters(raw, queryFilterOptions).search[PRESENCE_PARAMS[dimension]];
    const next = current === undefined ? "any" : current === "any" ? "none" : undefined;
    applyPresence(dimension, next);
  };
  const clearPresence = (dimension: PresenceDimension) =>
    updateSearch({ [PRESENCE_PARAMS[dimension]]: undefined });
  const clearSigned = () => updateSearch({ signed: undefined });
  const clearOvernumbered = () => updateSearch({ overnumbered: undefined });
  const clearAltered = () => updateSearch({ altered: undefined });
  const clearProxy = () => updateSearch({ proxy: undefined });
  const clearGraded = () => updateSearch({ graded: undefined });
  const clearBanned = () => updateSearch({ banned: undefined });
  const clearErrata = () => updateSearch({ errata: undefined });
  const clearNoImage = () => updateSearch({ noImage: undefined });
  const clearStandard = () => updateSearch({ standard: undefined });

  const setSortBy = (sort: SortOption) => {
    viewPrefs.setSort(sort);
    updateSearch({ sort: sort === viewDefaults.sort ? undefined : sort });
  };

  const setSortDir = (dir: SortDirection) => {
    viewPrefs.setSortDir(dir);
    updateSearch({ sortDir: dir === viewDefaults.sortDir ? undefined : dir });
  };

  const setView = (v: "cards" | "printings" | "copies") => {
    updateSearch({ view: v === defaultView ? undefined : v });
  };

  const setGroupBy = (groupBy: GroupByField) => {
    viewPrefs.setGroupBy(groupBy);
    updateSearch({ groupBy: groupBy === viewDefaults.groupBy ? undefined : groupBy });
  };

  const setGroupDir = (dir: SortDirection) => {
    viewPrefs.setGroupDir(dir);
    updateSearch({ groupDir: dir === viewDefaults.groupDir ? undefined : dir });
  };

  return {
    setSearch,
    toggleArrayFilter,
    toggleSignedFilter,
    flipSignedFilter,
    setArrayFilter,
    setArrayFilters,
    setRange,
    setRanges,
    setOwnedCountRange,
    clearOwned,
    toggleSigned,
    toggleOvernumbered,
    toggleAltered,
    toggleProxy,
    toggleGraded,
    cyclePresence,
    clearPresence,
    toggleBanned,
    toggleErrata,
    toggleNoImage,
    toggleStandard,
    clearSigned,
    clearOvernumbered,
    clearAltered,
    clearProxy,
    clearGraded,
    clearBanned,
    clearErrata,
    clearNoImage,
    clearStandard,
    setSortBy,
    setSortDir,
    setView,
    setGroupBy,
    setGroupDir,
    clearAllFilters,
  };
}
