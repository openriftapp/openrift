import { totalQuantity } from "@openrift/shared/deck-rules";
import type { LabelMap } from "@openrift/shared/enum-label";
import { enumLabel } from "@openrift/shared/enum-label";
import type { CardType } from "@openrift/shared/types/enums";

import { comboKey } from "@/features/collections/lib/stat-types";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import { TYPE_GROUP_ORDER } from "@/features/decks/lib/deck-card-sort";
import { copyOwnershipStatus } from "@/features/decks/lib/deck-overview-derive";
import type { CardOwnership } from "@/features/decks/lib/deck-ownership-types";
import { m } from "@/paraglide/messages.js";

/** "none" renders the zone as one flat run with no sub-headers. */
export type DeckOverviewGroup = "type" | "energy" | "domain" | "ownership" | "none";

export type DeckListGroup = DeckOverviewGroup | "set";

/** `label` is `null` for the single "none" group. */
export interface DeckCardGroup {
  key: string;
  label: string | null;
  cards: DeckBuilderCard[];
}

export interface DeckCardGroupContext {
  typeLabels: LabelMap;
  domainLabels: LabelMap;
  domainOrder: readonly string[];
  getEntry?: (card: DeckBuilderCard) => CardOwnership | undefined;
}

const OWNERSHIP_GROUP_KEYS = ["owned", "locked", "partial", "missing"] as const;

function ownershipGroupLabel(key: (typeof OWNERSHIP_GROUP_KEYS)[number]): string {
  switch (key) {
    case "owned": {
      return m.decks_editor_group_owned();
    }
    case "locked": {
      return m.decks_overview_own_locked();
    }
    case "partial": {
      return m.decks_editor_group_missing_copies();
    }
    default: {
      return m.decks_editor_group_not_owned();
    }
  }
}

/** Cards without an entry count as owned: ownership data covers every deck card when it is loaded at all. */
function ownershipBucket(entry: CardOwnership | undefined): (typeof OWNERSHIP_GROUP_KEYS)[number] {
  if (!entry || entry.shortfall <= 0) {
    return "owned";
  }
  if (entry.unowned <= 0) {
    return "locked";
  }
  return entry.owned > 0 || entry.locked > 0 ? "partial" : "missing";
}

/** Unit → Spell → Gear ladder first, anything else after in first-seen order. */
function orderedTypeKeys(grouped: Map<CardType, DeckBuilderCard[]>): CardType[] {
  return [
    ...TYPE_GROUP_ORDER.filter((type) => grouped.has(type)),
    ...[...grouped.keys()].filter((type) => !TYPE_GROUP_ORDER.includes(type)),
  ];
}

/**
 * The caller sorts inside each group (sortDeckOverviewList); this only
 * decides membership, header text, and group order. `dir` flips the group
 * order; membership never changes with direction.
 */
export function groupDeckCards(
  cards: DeckBuilderCard[],
  groupBy: DeckOverviewGroup,
  dir: "asc" | "desc",
  ctx: DeckCardGroupContext,
): DeckCardGroup[] {
  if (cards.length === 0) {
    return [];
  }
  const groups = buildGroups(cards, groupBy, ctx);
  return dir === "desc" ? groups.toReversed() : groups;
}

function buildGroups(
  cards: DeckBuilderCard[],
  groupBy: DeckOverviewGroup,
  ctx: DeckCardGroupContext,
): DeckCardGroup[] {
  if (groupBy === "none") {
    return [{ key: "all", label: null, cards }];
  }

  if (groupBy === "type") {
    const grouped = Map.groupBy(cards, (card) => card.cardType);
    return orderedTypeKeys(grouped).map((type) => ({
      key: type,
      label: m.decks_editor_group_type({ type: enumLabel(ctx.typeLabels, type), slug: type }),
      cards: grouped.get(type) ?? [],
    }));
  }

  if (groupBy === "energy") {
    // Costless cards (runes, battlefields parked in overflow) trail the
    // numeric buckets; they never masquerade as 0-cost plays.
    const grouped = Map.groupBy(cards, (card) => card.energy ?? null);
    const numeric = [...grouped.keys()]
      .filter((energy): energy is number => energy !== null)
      .toSorted((a, b) => a - b);
    const groups: DeckCardGroup[] = numeric.map((energy) => ({
      key: `energy-${energy}`,
      label: m.decks_editor_group_energy({ energy }),
      cards: grouped.get(energy) ?? [],
    }));
    const costless = grouped.get(null);
    if (costless) {
      groups.push({
        key: "energy-none",
        label: m.decks_editor_group_no_energy(),
        cards: costless,
      });
    }
    return groups;
  }

  if (groupBy === "domain") {
    const grouped = Map.groupBy(cards, (card) => comboKey(card.domains, ctx.domainOrder));
    /** Must match the stats charts' ordering: a combo sits at the average position of its domains. */
    const comboPosition = (key: string) => {
      if (key === "") {
        return Number.POSITIVE_INFINITY;
      }
      const domains = key.split("+");
      return (
        domains.reduce((sum, domain) => sum + ctx.domainOrder.indexOf(domain), 0) / domains.length
      );
    };
    const orderedKeys = [...grouped.keys()].toSorted((a, b) => {
      const posDiff = comboPosition(a) - comboPosition(b);
      if (posDiff !== 0 && !Number.isNaN(posDiff)) {
        return posDiff;
      }
      return a.split("+").length - b.split("+").length;
    });
    return orderedKeys.map((key) => ({
      key: key === "" ? "domain-none" : `domain-${key}`,
      label:
        key === ""
          ? m.decks_editor_group_no_domain()
          : key
              .split("+")
              .map((domain) => enumLabel(ctx.domainLabels, domain))
              .join(" / "),
      cards: grouped.get(key) ?? [],
    }));
  }

  const grouped = Map.groupBy(cards, (card) => ownershipBucket(ctx.getEntry?.(card)));
  return OWNERSHIP_GROUP_KEYS.filter((key) => grouped.has(key)).map((key) => ({
    key,
    label: ownershipGroupLabel(key),
    cards: grouped.get(key) ?? [],
  }));
}

export interface CopyRowGroup<Row> {
  group: DeckCardGroup;
  count: number;
  rows: Row[];
}

const COPY_GROUP_KEYS = ["owned", "locked", "proxy", "missing"] as const;

/** With `splitByCopy`, ownership groups hold copies, not cards. Borrowed copies count as owned. */
export function copyRowGroups<Row extends { card: DeckBuilderCard; copyIndex?: number | null }>(
  groups: DeckCardGroup[],
  rowsFor: (cards: DeckBuilderCard[]) => Row[],
  options: {
    splitByCopy: boolean;
    dir: "asc" | "desc";
    getEntry?: (card: DeckBuilderCard) => CardOwnership | undefined;
  },
): CopyRowGroup<Row>[] {
  if (!options.splitByCopy) {
    return groups.map((group) => ({
      group,
      count: totalQuantity(group.cards),
      rows: rowsFor(group.cards),
    }));
  }
  const rows = rowsFor(groups.flatMap((group) => group.cards));
  const byKey = Map.groupBy(rows, (row): (typeof COPY_GROUP_KEYS)[number] => {
    const entry = options.getEntry?.(row.card);
    const status = entry ? copyOwnershipStatus(entry, row.copyIndex ?? 0) : "owned";
    return status === "borrowed" ? "owned" : status;
  });
  const keys = COPY_GROUP_KEYS.filter((key) => byKey.has(key));
  const ordered = options.dir === "desc" ? keys.toReversed() : keys;
  return ordered.map((key) => {
    const keyRows = byKey.get(key) ?? [];
    return {
      group: {
        key,
        label: key === "proxy" ? m.collections_copies_marker_proxy() : ownershipGroupLabel(key),
        cards: [...new Set(keyRows.map((row) => row.card))],
      },
      count: keyRows.length,
      rows: keyRows,
    };
  });
}
