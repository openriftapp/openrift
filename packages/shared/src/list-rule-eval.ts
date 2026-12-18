import type { CardSearchContext } from "./filters-shared.js";
import { cardSearchContext } from "./filters-shared.js";
import { cardMatchContext, filterCards } from "./filters.js";
import type { LegalityContext } from "./format-legality.js";
import { getPlaysetSize } from "./playset.js";
import { indexByPrinting } from "./printing-side.js";
import type { SearchVocabulary } from "./search-query/bind.js";
import type { SearchCopy } from "./search-query/evaluate.js";
import { searchPredicate, searchUsesCopyKeys } from "./search-query/evaluate.js";
import { isStandardPrinting } from "./standard.js";
import type { EntrySource, ListIntent, ListKind } from "./types/api/list.js";
import type { PriceLookup } from "./types/api/pricing.js";
import type { TradePreference } from "./types/api/trade-preferences.js";
import type { Card, Printing } from "./types/catalog.js";
import type { EnumOrders } from "./types/enums.js";
import type {
  ListRule,
  ListRuleCombine,
  RuleQuantity,
  TradeKeepFirst,
  TradeRule,
  TradeRuleCombine,
  WishRule,
  WishRuleCombine,
} from "./types/list-rule.js";
import { ruleFiltersOnPrice } from "./types/list-rule.js";

/** Reference-table orders for keep/offer ranking (plain first, premium last; conditions best first). Never sourced from prices, so the split stays stable over time. */
export type KeepPriorityOrders = Pick<EnumOrders, "finishes" | "rarities" | "artVariants"> & {
  conditions: readonly string[];
};

function orderRank(order: readonly string[], slug: string): number {
  return order.indexOf(slug);
}

/**
 * Keep-priority comparator for printings only; `reserved` is handled by the
 * caller ({@link copyKeepComparator}), not here.
 */
function comparePrintingKeepPriority(
  a: Printing,
  b: Printing,
  orders: KeepPriorityOrders,
  keepFirst: TradeKeepFirst,
): number {
  const standardOrder = Number(isStandardPrinting(a)) - Number(isStandardPrinting(b));
  return (
    (keepFirst === "plain" ? -standardOrder : standardOrder) ||
    orderRank(orders.rarities, b.rarity) - orderRank(orders.rarities, a.rarity) ||
    orderRank(orders.finishes, b.finish) - orderRank(orders.finishes, a.finish) ||
    Number(b.markers.length > 0) - Number(a.markers.length > 0) ||
    orderRank(orders.artVariants, b.artVariant) - orderRank(orders.artVariants, a.artVariant) ||
    Number(b.isOvernumbered) - Number(a.isOvernumbered) ||
    Number(b.isSigned) - Number(a.isSigned) ||
    a.canonicalRank - b.canonicalRank
  );
}

const EMPTY_TRADE_PREFERENCE: TradePreference = {
  pricePref: null,
  priceAbsoluteCents: null,
  tradeType: null,
};

/** A copy owned by the list owner, fed into trade-rule evaluation. */
export interface OwnedCopyRow extends SearchCopy {
  copyId: string;
  printingId: string;
  cardId: string;
  collectionId: string;
  reserved: boolean;
}

/** Only an organize list's rules may produce proxies. */
export function ruleCopiesForIntent<Copy extends { isProxy: boolean }>(
  intent: ListIntent,
  copies: readonly Copy[],
): Copy[] {
  return intent === "organize" ? [...copies] : copies.filter((copy) => !copy.isProxy);
}

export interface RuleEvalContext {
  catalog: Printing[];
  ownedCopies?: OwnedCopyRow[];
  customTagAssignments?: Record<string, readonly string[]>;
  enumOrders?: KeepPriorityOrders;
  priceLookup?: PriceLookup;
  vocabulary?: SearchVocabulary;
  keywordReverseMap?: Map<string, string>;
  legality?: LegalityContext;
}

function ruleSearchContext(
  ctx: RuleEvalContext,
  getPrice: ((printing: Printing) => number | undefined) | undefined,
  getCopies?: (printing: Printing) => readonly SearchCopy[],
): CardSearchContext {
  return cardSearchContext({
    vocabulary: ctx.vocabulary,
    keywordReverseMap: ctx.keywordReverseMap,
    customTagAssignments: ctx.customTagAssignments,
    rarityOrder: undefined,
    strict: true,
    getPrice,
    legality: ctx.legality,
    getCopies,
    conditionOrder: ctx.enumOrders?.conditions,
  });
}

function rulePriceResolver(
  rule: ListRule,
  ctx: RuleEvalContext,
): ((printing: Printing) => number | undefined) | undefined {
  const { priceLookup } = ctx;
  const marketplace = rule.priceMarketplace;
  if (!priceLookup || marketplace === undefined) {
    return undefined;
  }
  return (printing) => priceLookup.get(printing.printingId, marketplace);
}

/**
 * A rule-produced entry, of the list's own kind. `quantity` is the desired
 * (wish) or surplus (trade) count; trade entries are always quantity 1 per copy.
 */
export interface VirtualEntry {
  kind: ListKind;
  cardId?: string;
  printingId?: string;
  copyId?: string;
  quantity: number;
  reserved?: boolean;
  acceptablePrintingIds?: ReadonlySet<string>;
}

function resolveQuantity(quantity: RuleQuantity, card: Card): number {
  if (quantity.mode === "fixed") {
    return Math.max(0, quantity.n);
  }
  return getPlaysetSize(card.types, card.keywords) * quantity.multiplier;
}

/** One wish rule's evaluated matches, keyed for the list's kind. */
interface WishRuleTargets {
  targets: Map<string, number>;
  matchedPrintings: Map<string, Set<string>>;
  netPrintings: Map<string, Set<string>>;
}

/**
 * netOwned rules relax price when netting (a budget must not decide what
 * already counts as owned); countSpecialVersions also relaxes the standard flag, but the want itself stays on the strict filter.
 */
function wishRuleTargets(
  rule: WishRule,
  listKind: ListKind,
  ctx: RuleEvalContext,
): WishRuleTargets {
  const matched = filterCards(
    ctx.catalog,
    rule.filter,
    ruleSearchContext(ctx, rulePriceResolver(rule, ctx)),
  );
  const excluded = new Set(rule.excludeIds);
  const targets = new Map<string, number>();
  const matchedPrintings = new Map<string, Set<string>>();
  if (listKind === "printing") {
    for (const printing of matched) {
      if (excluded.has(printing.printingId)) {
        continue;
      }
      // Both sides of a double-sided printing match; the larger playset of its cards wins.
      targets.set(
        printing.printingId,
        Math.max(
          targets.get(printing.printingId) ?? 0,
          resolveQuantity(rule.quantity, printing.card),
        ),
      );
    }
    return { targets, matchedPrintings, netPrintings: matchedPrintings };
  }
  for (const printing of matched) {
    if (excluded.has(printing.cardId)) {
      continue;
    }
    if (!targets.has(printing.cardId)) {
      targets.set(printing.cardId, resolveQuantity(rule.quantity, printing.card));
    }
    const printings = matchedPrintings.get(printing.cardId);
    if (printings) {
      printings.add(printing.printingId);
    } else {
      matchedPrintings.set(printing.cardId, new Set([printing.printingId]));
    }
  }
  const relaxPrice = rule.netOwned === true && ruleFiltersOnPrice(rule);
  const relaxStandard =
    rule.countSpecialVersions === true && rule.netOwned === true && rule.filter.isStandard === true;
  if (!relaxPrice && !relaxStandard) {
    // netPrintings aliases matchedPrintings here; callers must not mutate one expecting the other to stay separate.
    return { targets, matchedPrintings, netPrintings: matchedPrintings };
  }
  const netFilter = {
    ...rule.filter,
    ...(relaxPrice ? { price: { min: null, max: null } } : {}),
    ...(relaxStandard ? { isStandard: null } : {}),
  };
  const relaxed = filterCards(
    ctx.catalog,
    netFilter,
    ruleSearchContext(ctx, relaxPrice ? undefined : rulePriceResolver(rule, ctx)),
  );
  const netPrintings = new Map<string, Set<string>>();
  for (const printing of relaxed) {
    if (!targets.has(printing.cardId)) {
      continue;
    }
    unionInto(netPrintings, printing.cardId, [printing.printingId]);
  }
  return { targets, matchedPrintings, netPrintings };
}

/**
 * Reserved copies (pinned to a live outgoing trade) and proxies don't count as owned,
 * so they can't suppress a netOwned shortfall. A double-sided copy has a row
 * per card but is one copy of its printing.
 */
function ownedCountsByPrinting(ctx: RuleEvalContext): Map<string, number> {
  const copiesByPrinting = new Map<string, Set<string>>();
  for (const copy of ctx.ownedCopies ?? []) {
    if (copy.reserved || copy.isProxy) {
      continue;
    }
    const copies = copiesByPrinting.get(copy.printingId) ?? new Set<string>();
    copies.add(copy.copyId);
    copiesByPrinting.set(copy.printingId, copies);
  }
  return new Map([...copiesByPrinting].map(([printingId, copies]) => [printingId, copies.size]));
}

function unionInto(map: Map<string, Set<string>>, key: string, printings: Iterable<string>): void {
  const existing = map.get(key);
  if (existing) {
    for (const id of printings) {
      existing.add(id);
    }
  } else {
    map.set(key, new Set(printings));
  }
}

/**
 * Sums owned copies across a card's netting pool; an owned copy outside the
 * pool doesn't count toward the target (price is never part of the pool, see {@link wishRuleTargets}).
 */
function countOwnedInPool(
  pool: ReadonlySet<string> | undefined,
  ownedByPrinting: Map<string, number>,
): number {
  if (!pool) {
    return 0;
  }
  let count = 0;
  for (const printingId of pool) {
    count += ownedByPrinting.get(printingId) ?? 0;
  }
  return count;
}

/** The owned count is subtracted from the net bucket once; subtracting per rule double-credits overlapping netOwned rules. */
function combineWishRules(
  rules: WishRule[],
  listKind: ListKind,
  ctx: RuleEvalContext,
  mode: WishRuleCombine,
): VirtualEntry[] {
  const combine = (a: number, b: number): number => (mode === "sum" ? a + b : Math.max(a, b));
  const byKey = new Map<string, { plain: number; net: number }>();
  const acceptableByKey = new Map<string, Set<string>>();
  const netPoolByKey = new Map<string, Set<string>>();
  let anyNet = false;
  for (const rule of rules) {
    anyNet ||= rule.netOwned === true;
    const { targets, matchedPrintings, netPrintings } = wishRuleTargets(rule, listKind, ctx);
    for (const [key, target] of targets) {
      const acc = byKey.get(key) ?? { plain: 0, net: 0 };
      if (rule.netOwned) {
        acc.net = combine(acc.net, target);
      } else {
        acc.plain = combine(acc.plain, target);
      }
      byKey.set(key, acc);
      const printings = matchedPrintings.get(key);
      if (printings) {
        unionInto(acceptableByKey, key, printings);
      }
      if (rule.netOwned) {
        const pool = netPrintings.get(key);
        if (pool) {
          unionInto(netPoolByKey, key, pool);
        }
      }
    }
  }
  const ownedByPrinting = anyNet ? ownedCountsByPrinting(ctx) : undefined;
  const entries: VirtualEntry[] = [];
  for (const [key, acc] of byKey) {
    const ownedCount = ownedByPrinting
      ? listKind === "printing"
        ? (ownedByPrinting.get(key) ?? 0)
        : countOwnedInPool(netPoolByKey.get(key), ownedByPrinting)
      : 0;
    const quantity = combine(acc.plain, Math.max(0, acc.net - ownedCount));
    if (quantity <= 0) {
      continue;
    }
    entries.push(
      listKind === "printing"
        ? { kind: "printing", printingId: key, quantity }
        : {
            kind: "card",
            cardId: key,
            quantity,
            acceptablePrintingIds: acceptableByKey.get(key),
          },
    );
  }
  return entries;
}

/** One trade rule's keep/offer split for one group (card or printing). */
interface TradeRulePool {
  keepN: number;
  ordered: OwnedCopyRow[];
  pinned: ReadonlySet<string>;
  keepFirst: TradeKeepFirst;
}

/**
 * Sorts reserved copies last (already promised to a trade, so they must
 * never fill a keep slot), then pinned copies first, then by printing niceness, then copy id.
 */
function copyKeepComparator(
  printingById: Map<string, Printing>,
  enumOrders: KeepPriorityOrders | undefined,
  pinned: ReadonlySet<string>,
  keepFirst: TradeKeepFirst,
): (first: OwnedCopyRow, second: OwnedCopyRow) => number {
  return (first, second) => {
    const byReserved = Number(first.reserved) - Number(second.reserved);
    if (byReserved !== 0) {
      return byReserved;
    }
    const byPinned = Number(pinned.has(second.copyId)) - Number(pinned.has(first.copyId));
    if (byPinned !== 0) {
      return byPinned;
    }
    const firstPrinting = printingById.get(first.printingId);
    const secondPrinting = printingById.get(second.printingId);
    if (enumOrders && firstPrinting && secondPrinting) {
      const byNiceness = comparePrintingKeepPriority(
        firstPrinting,
        secondPrinting,
        enumOrders,
        keepFirst,
      );
      if (byNiceness !== 0) {
        return byNiceness;
      }
    }
    return first.copyId.localeCompare(second.copyId);
  };
}

/** Pinned copies stay kept past the keep count, unless already promised to a trade. */
function isKept(
  copy: OwnedCopyRow,
  index: number,
  keepN: number,
  pinned: ReadonlySet<string>,
): boolean {
  return index < keepN || (pinned.has(copy.copyId) && !copy.reserved);
}

/** Must call the same {@link filterCards} / {@link wishRuleTargets} as the evaluator, or a printing omitted here is one the evaluator would still match. */
export function ownedCopyPrintingScope(
  rules: readonly ListRule[],
  listKind: ListKind,
  ctx: RuleEvalContext,
): string[] {
  const scope = new Set<string>();
  const addAll = (sets: Iterable<Set<string>>) => {
    for (const set of sets) {
      for (const id of set) {
        scope.add(id);
      }
    }
  };
  for (const rule of rules) {
    if (rule.kind === "trade") {
      // Copy keys need the copies this scope decides to load, so it widens to the rule without its search.
      const filter = searchUsesCopyKeys(rule.filter.search)
        ? { ...rule.filter, search: "" }
        : rule.filter;
      for (const printing of filterCards(
        ctx.catalog,
        filter,
        ruleSearchContext(ctx, rulePriceResolver(rule, ctx)),
      )) {
        scope.add(printing.printingId);
      }
      continue;
    }
    if (!rule.netOwned) {
      continue;
    }
    const { targets, matchedPrintings, netPrintings } = wishRuleTargets(rule, listKind, ctx);
    if (listKind === "printing") {
      for (const id of targets.keys()) {
        scope.add(id);
      }
      continue;
    }
    // netPrintings may just alias matchedPrintings; union both so neither branch is missed.
    addAll(netPrintings.values());
    addAll(matchedPrintings.values());
  }
  return [...scope];
}

function tradeRuleMatches(
  rule: TradeRule,
  ctx: RuleEvalContext,
  copies: readonly OwnedCopyRow[],
): OwnedCopyRow[] {
  const getPrice = rulePriceResolver(rule, ctx);
  if (!searchUsesCopyKeys(rule.filter.search)) {
    const passing = new Set(
      filterCards(ctx.catalog, rule.filter, ruleSearchContext(ctx, getPrice)).map(
        (printing) => `${printing.printingId}:${printing.cardId}`,
      ),
    );
    return copies.filter((copy) => passing.has(`${copy.printingId}:${copy.cardId}`));
  }
  const copiesByPrinting = Map.groupBy(
    [...new Map(copies.map((copy) => [copy.copyId, copy])).values()],
    (copy) => copy.printingId,
  );
  const context = ruleSearchContext(
    ctx,
    getPrice,
    (printing) => copiesByPrinting.get(printing.printingId) ?? [],
  );
  const sideByKey = new Map<string, Printing>();
  for (const printing of filterCards(ctx.catalog, rule.filter, context)) {
    sideByKey.set(`${printing.printingId}:${printing.cardId}`, printing);
  }
  const matchesQuery = searchPredicate(rule.filter.search, context.vocabulary, context.strict);
  const matchContext = cardMatchContext(ctx.catalog, rule.filter, context);
  return copies.filter((copy) => {
    const side = sideByKey.get(`${copy.printingId}:${copy.cardId}`);
    return side !== undefined && matchesQuery(side, { ...matchContext, copy });
  });
}

/**
 * Groups a trade rule's candidate copies by `keepPer` (card or printing),
 * ordered keep-first via {@link copyKeepComparator}.
 */
function tradeRulePools(
  rule: TradeRule,
  ctx: RuleEvalContext,
  cardById: Map<string, Card>,
  printingById: Map<string, Printing>,
): Map<string, TradeRulePool> {
  const excludedCollections = new Set(rule.collectionIdsExclude);
  const inCollections = (ctx.ownedCopies ?? []).filter(
    (copy) =>
      (rule.collectionIds === null || rule.collectionIds.includes(copy.collectionId)) &&
      !excludedCollections.has(copy.collectionId),
  );
  const candidates = tradeRuleMatches(rule, ctx, inCollections);
  // A pin counts only on a rule that matches the copy, never through another rule in count modes.
  const candidateIds = new Set(candidates.map((copy) => copy.copyId));
  const pinned = new Set(rule.keepCopyIds.filter((copyId) => candidateIds.has(copyId)));
  const keepFirst = rule.keepFirst ?? "special";
  const compare = copyKeepComparator(printingById, ctx.enumOrders, pinned, keepFirst);
  const pools = new Map<string, TradeRulePool>();
  const grouped = Map.groupBy(candidates, (copy) =>
    rule.keepPer === "printing" ? copy.printingId : copy.cardId,
  );
  for (const [key, rows] of grouped) {
    // A double-sided copy has a row per card; a printing pool counts the copy once and takes
    // its playset size from side 1's card.
    const copies = [...new Map(rows.map((copy) => [copy.copyId, copy])).values()];
    const cardId =
      rule.keepPer === "printing" ? (printingById.get(key)?.cardId ?? copies[0]?.cardId) : key;
    const card = cardById.get(cardId ?? "");
    if (!card) {
      continue;
    }
    pools.set(key, {
      keepN: resolveQuantity(rule.keepPerCard, card),
      ordered: copies.toSorted(compare),
      pinned,
      keepFirst,
    });
  }
  return pools;
}

/** The count-mode accumulator for one group: keep counts + the copy union. */
interface CountGroupAcc {
  keeps: number[];
  copies: Map<string, OwnedCopyRow>;
  pinned: Set<string>;
  keepFirst: TradeKeepFirst;
}

export interface TradeCopySplit {
  kept: OwnedCopyRow[];
  offered: OwnedCopyRow[];
}

function splitMatched(matched: Map<string, OwnedCopyRow>, kept: Set<string>): TradeCopySplit {
  const copies = [...matched.values()];
  return {
    kept: copies.filter((copy) => kept.has(copy.copyId)),
    offered: copies.filter((copy) => !kept.has(copy.copyId)),
  };
}

/**
 * `protect`: a copy is offered only if some rule matched it and no rule kept
 * it. `count-sum`/`count-max`: keep counts combine per grouping (card vs printing) before the nicest N are kept.
 */
export function splitTradeCopies(
  rules: TradeRule[],
  ctx: RuleEvalContext,
  combine?: ListRuleCombine | null,
): TradeCopySplit {
  const mode: TradeRuleCombine =
    combine === "count-sum" || combine === "count-max" ? combine : "protect";
  const cardById = new Map<string, Card>();
  for (const printing of ctx.catalog) {
    if (!cardById.has(printing.cardId)) {
      cardById.set(printing.cardId, printing.card);
    }
  }
  const printingById = indexByPrinting(ctx.catalog);
  const pooled = rules.map((rule) => ({
    keepPer: rule.keepPer ?? "card",
    pool: tradeRulePools(rule, ctx, cardById, printingById),
  }));
  if (mode === "protect") {
    const matched = new Map<string, OwnedCopyRow>();
    const kept = new Set<string>();
    for (const { pool } of pooled) {
      for (const { keepN, ordered, pinned } of pool.values()) {
        ordered.forEach((copy, index) => {
          matched.set(copy.copyId, copy);
          if (isKept(copy, index, keepN, pinned)) {
            kept.add(copy.copyId);
          }
        });
      }
    }
    return splitMatched(matched, kept);
  }
  const layers = {
    card: new Map<string, CountGroupAcc>(),
    printing: new Map<string, CountGroupAcc>(),
  };
  for (const { keepPer, pool } of pooled) {
    const layer = layers[keepPer];
    for (const [key, { keepN, ordered, pinned, keepFirst }] of pool) {
      // The first rule covering a group decides its keep order.
      const acc = layer.get(key) ?? {
        keeps: [] as number[],
        copies: new Map<string, OwnedCopyRow>(),
        pinned: new Set<string>(),
        keepFirst,
      };
      acc.keeps.push(keepN);
      for (const id of pinned) {
        acc.pinned.add(id);
      }
      for (const copy of ordered) {
        acc.copies.set(copy.copyId, copy);
      }
      layer.set(key, acc);
    }
  }
  const matched = new Map<string, OwnedCopyRow>();
  const kept = new Set<string>();
  for (const layer of [layers.card, layers.printing]) {
    for (const { keeps, copies, pinned, keepFirst } of layer.values()) {
      const keepTotal =
        mode === "count-sum" ? keeps.reduce((a, b) => a + b, 0) : Math.max(...keeps);
      const compare = copyKeepComparator(printingById, ctx.enumOrders, pinned, keepFirst);
      [...copies.values()].toSorted(compare).forEach((copy, index) => {
        matched.set(copy.copyId, copy);
        if (isKept(copy, index, keepTotal, pinned)) {
          kept.add(copy.copyId);
        }
      });
    }
  }
  return splitMatched(matched, kept);
}

/**
 * Evaluates a single rule via {@link evaluateListRules}; with one rule, every combine mode coincides.
 */
export function evaluateListRule(
  rule: ListRule,
  listKind: ListKind,
  ctx: RuleEvalContext,
): VirtualEntry[] {
  return evaluateListRules([rule], listKind, ctx);
}

/**
 * Wish rules combine via {@link combineWishRules} (sum default / max); trade
 * rules via {@link splitTradeCopies} (protect default / count-sum / count-max). A missing or unrecognized mode falls back to the default.
 */
export function evaluateListRules(
  rules: ListRule[],
  listKind: ListKind,
  ctx: RuleEvalContext,
  combine?: ListRuleCombine | null,
): VirtualEntry[] {
  const wishRules = rules.filter((rule) => rule.kind === "wish");
  const tradeRules = rules.filter((rule) => rule.kind === "trade");
  const wishMode: WishRuleCombine = combine === "max" ? "max" : "sum";
  const offered = tradeRules.length > 0 ? splitTradeCopies(tradeRules, ctx, combine).offered : [];
  return [
    ...(wishRules.length > 0 ? combineWishRules(wishRules, listKind, ctx, wishMode) : []),
    ...offered.map((copy): VirtualEntry => ({
      kind: "copy",
      copyId: copy.copyId,
      quantity: 1,
      reserved: copy.reserved,
    })),
  ];
}

/**
 * Excludes a card or printing id from every wish rule whose filter matches it, or pins a copy id
 * on every trade rule, per the list kind. Returns null when nothing would change.
 */
export function dropTargetFromRules(
  rules: readonly ListRule[],
  listKind: ListKind,
  targetId: string,
  ctx: RuleEvalContext,
): ListRule[] | null {
  let changed = false;
  const next = rules.map((rule): ListRule => {
    if (rule.kind === "trade") {
      if (listKind !== "copy" || rule.keepCopyIds.includes(targetId)) {
        return rule;
      }
      changed = true;
      return { ...rule, keepCopyIds: [...rule.keepCopyIds, targetId] };
    }
    if (listKind === "copy" || rule.excludeIds.includes(targetId)) {
      return rule;
    }
    const matches = filterCards(
      ctx.catalog,
      rule.filter,
      ruleSearchContext(ctx, rulePriceResolver(rule, ctx)),
    ).some(
      (printing) => (listKind === "card" ? printing.cardId : printing.printingId) === targetId,
    );
    if (!matches) {
      return rule;
    }
    changed = true;
    return { ...rule, excludeIds: [...rule.excludeIds, targetId] };
  });
  return changed ? next : null;
}

/** A persisted (manual) `list_entries` row, fed into {@link expandList}. */
export interface ManualEntryRow {
  id: string;
  kind: ListKind;
  cardId?: string | null;
  printingId?: string | null;
  copyId?: string | null;
  quantity: number;
  tradeOverride: TradePreference;
}

/** The merged result of manual entries ∪ rule output. */
export interface ExpandedEntry {
  kind: ListKind;
  cardId?: string;
  printingId?: string;
  copyId?: string;
  quantity: number;
  ruleQuantity: number;
  id: string | null;
  source: EntrySource;
  tradeOverride: TradePreference;
  reserved?: boolean;
  acceptablePrintingIds?: ReadonlySet<string>;
}

/** Dedup key for an entry: copies by `copyId`, card/printing lists by `cardId`/`printingId`. */
function targetKey(
  kind: ListKind,
  entry: { cardId?: string | null; printingId?: string | null; copyId?: string | null },
): string | null {
  if (kind === "copy") {
    return entry.copyId ?? null;
  }
  if (kind === "printing") {
    return entry.printingId ?? null;
  }
  return entry.cardId ?? null;
}

/** Mutable accumulator that tracks the manual and rule parts independently. */
interface ExpansionAcc {
  kind: ListKind;
  cardId?: string;
  printingId?: string;
  copyId?: string;
  manualQuantity: number;
  ruleQuantity: number;
  id: string | null;
  hasManual: boolean;
  hasRule: boolean;
  tradeOverride: TradePreference;
  reserved?: boolean;
  acceptablePrintingIds?: ReadonlySet<string>;
}

/**
 * Merges manual entries with pre-combined rule output by key: card/printing
 * quantities add (manual + rule), copy conflicts union with the manual row winning; `source` is `"both"` when manual and rule both hit a key.
 */
export function expandList(
  listKind: ListKind,
  manualEntries: ManualEntryRow[],
  ruleEntries: VirtualEntry[],
): ExpandedEntry[] {
  const byKey = new Map<string, ExpansionAcc>();
  for (const manual of manualEntries) {
    const key = targetKey(listKind, manual);
    if (key === null) {
      continue;
    }
    byKey.set(key, {
      kind: listKind,
      cardId: manual.cardId ?? undefined,
      printingId: manual.printingId ?? undefined,
      copyId: manual.copyId ?? undefined,
      manualQuantity: manual.quantity,
      ruleQuantity: 0,
      id: manual.id,
      hasManual: true,
      hasRule: false,
      tradeOverride: manual.tradeOverride,
    });
  }
  for (const rule of ruleEntries) {
    const key = targetKey(listKind, rule);
    if (key === null) {
      continue;
    }
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        kind: listKind,
        cardId: rule.cardId,
        printingId: rule.printingId,
        copyId: rule.copyId,
        manualQuantity: 0,
        ruleQuantity: listKind === "copy" ? 1 : rule.quantity,
        id: null,
        hasManual: false,
        hasRule: true,
        tradeOverride: EMPTY_TRADE_PREFERENCE,
        reserved: rule.reserved,
        acceptablePrintingIds: rule.acceptablePrintingIds,
      });
      continue;
    }
    existing.hasRule = true;
    if (listKind === "copy") {
      existing.ruleQuantity = 1;
      existing.reserved ??= rule.reserved;
    } else {
      // Rule entries arrive pre-combined per key; max here is a residual guard, not real combining.
      existing.ruleQuantity = Math.max(existing.ruleQuantity, rule.quantity);
      existing.acceptablePrintingIds =
        !existing.hasManual && existing.acceptablePrintingIds && rule.acceptablePrintingIds
          ? new Set([...existing.acceptablePrintingIds, ...rule.acceptablePrintingIds])
          : undefined;
    }
  }
  return [...byKey.values()].map((acc) => ({
    kind: acc.kind,
    cardId: acc.cardId,
    printingId: acc.printingId,
    copyId: acc.copyId,
    quantity:
      listKind === "copy"
        ? acc.hasManual
          ? acc.manualQuantity
          : acc.ruleQuantity
        : acc.manualQuantity + acc.ruleQuantity,
    ruleQuantity: acc.ruleQuantity,
    id: acc.id,
    source: acc.hasManual && acc.hasRule ? "both" : acc.hasManual ? "manual" : "rule",
    tradeOverride: acc.tradeOverride,
    reserved: acc.reserved,
    acceptablePrintingIds: acc.hasManual ? undefined : acc.acceptablePrintingIds,
  }));
}
