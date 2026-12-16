import type { ListIntent, ListKind } from "@openrift/shared/types/api/list";
import type {
  ListRuleCombine,
  TradeKeepFirst,
  TradeKeepPer,
} from "@openrift/shared/types/list-rule";
import { defaultRuleCombine, MAX_LIST_RULES } from "@openrift/shared/types/list-rule";
import type { Marketplace } from "@openrift/shared/types/pricing";
import { WellKnown } from "@openrift/shared/well-known";
import { PlusIcon, Trash2Icon } from "lucide-react";
import type { ReactNode } from "react";

import { MultiSelectCombobox } from "@/components/multi-select-combobox";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Switch } from "@/components/ui/switch";
import { useCards } from "@/features/cards/hooks/use-cards";
import { RuleExceptions } from "@/features/lists/components/rule-exceptions";
import {
  CONTROL_WIDTH,
  FilterRow,
  RuleFilterEditor,
} from "@/features/lists/components/rule-filter-editor";
import { QuantityControl } from "@/features/lists/components/rule-quantity-control";
import { rulePresetsFor } from "@/features/rules/lib/rule-presets";
import type { RuleWording } from "@/features/rules/lib/rule-wording";
import { netOwnedHint, ruleCountLabel } from "@/features/rules/lib/rule-wording";
import { useRuleEditorStore } from "@/features/rules/stores/rule-editor-store";
import { dimensionSign, flipSignedValues, toggleSignedValue } from "@/lib/filter-sign";
import { m } from "@/paraglide/messages.js";
import { useDisplayStore } from "@/stores/display-store";

/** Each rule is a full-catalog pass at read time, hence the `MAX_LIST_RULES` cap. */
export function RuleList({
  intent,
  kind,
  wording,
  collectionOptions,
  perRuleCounts,
  footer,
}: {
  intent: ListIntent;
  kind: ListKind;
  wording: RuleWording;
  collectionOptions: { value: string; label: string }[];
  perRuleCounts?: number[];
  footer?: ReactNode;
}) {
  const rules = useRuleEditorStore((state) => state.rules);
  const ruleKeys = useRuleEditorStore((state) => state.ruleKeys);
  const addRule = useRuleEditorStore((state) => state.addRule);
  const addDrafts = useRuleEditorStore((state) => state.addDrafts);
  const preferredLanguages = useDisplayStore((state) => state.languages);
  // Set-scoped presets snapshot the catalog's current main sets at apply time.
  const { sets } = useCards();
  const mainSetSlugs = sets
    .filter((set) => set.setType === WellKnown.setType.MAIN)
    .map((set) => set.slug);
  const presets = rulePresetsFor(intent, kind);

  return (
    <div className="flex flex-col gap-4">
      {rules.length === 0 && (
        <>
          <p className="text-muted-foreground text-sm">{wording.emptyMessage}</p>
          <div className="flex flex-col gap-2">
            {presets.map((preset) => (
              <Button
                key={preset.id}
                type="button"
                variant="outline"
                className="h-auto flex-col items-start gap-0.5 py-2 text-left whitespace-normal"
                onClick={() =>
                  addDrafts(preset.build({ languages: preferredLanguages, mainSetSlugs }))
                }
              >
                <span>{preset.label}</span>
                <span className="text-muted-foreground font-normal">{preset.description}</span>
              </Button>
            ))}
          </div>
        </>
      )}

      {rules.map((_, index) => (
        <RuleBlock
          key={ruleKeys[index]}
          index={index}
          kind={kind}
          title={m.lists_rule_block_title({ number: index + 1 })}
          matchCount={perRuleCounts?.[index]}
          wording={wording}
          collectionOptions={collectionOptions}
        />
      ))}

      {rules.length >= 2 && <RuleCombineRow kind={kind} wording={wording} />}

      {footer}

      {rules.length < MAX_LIST_RULES && (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => addRule(preferredLanguages)}
        >
          <PlusIcon />
          {m.lists_rule_add_rule()}
        </Button>
      )}
    </div>
  );
}

function keepFirstOptions() {
  return [
    { value: "special", label: m.lists_rule_keep_first_special() },
    { value: "plain", label: m.lists_rule_keep_first_plain() },
  ] as const;
}

function keepPerOptions() {
  return [
    { value: "card", label: m.lists_rule_keep_per_card() },
    { value: "printing", label: m.lists_rule_keep_per_printing() },
  ] as const;
}

/** The store's `null` renders as the kind's default so the select never looks unset. */
function RuleCombineRow({ kind, wording }: { kind: ListKind; wording: RuleWording }) {
  const ruleCombine = useRuleEditorStore((state) => state.ruleCombine);
  const setRuleCombine = useRuleEditorStore((state) => state.setRuleCombine);
  const options = wording.combineOptions;
  const value = ruleCombine ?? defaultRuleCombine(kind);

  return (
    <>
      <FilterRow label={m.lists_rule_overlap_label()}>
        <SimpleSelect
          items={options}
          value={value}
          onChange={(next) => setRuleCombine(next as ListRuleCombine)}
          label={m.lists_rule_overlap_label()}
          className={CONTROL_WIDTH}
        />
      </FilterRow>
      <p className="text-muted-foreground -mt-3 text-sm">{wording.combineHint(value)}</p>
    </>
  );
}

function RuleBlock({
  index,
  kind,
  title,
  matchCount,
  wording,
  collectionOptions,
}: {
  index: number;
  kind: ListKind;
  title: string;
  matchCount?: number;
  wording: RuleWording;
  collectionOptions: { value: string; label: string }[];
}) {
  const removeRule = useRuleEditorStore((state) => state.removeRule);
  const netOwned = useRuleEditorStore((state) => state.rules[index]?.netOwned ?? false);

  return (
    <Card size="sm" className="px-3">
      <div className="flex items-center justify-between">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-medium">{title}</span>
          {matchCount !== undefined && (
            <span className="text-muted-foreground text-xs">
              {ruleCountLabel(matchCount, kind, wording, netOwned)}
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={m.lists_rule_remove_rule_aria({ number: index + 1 })}
          onClick={() => removeRule(index)}
        >
          <Trash2Icon />
        </Button>
      </div>
      <RuleFields
        index={index}
        kind={kind}
        wording={wording}
        collectionOptions={collectionOptions}
      />
    </Card>
  );
}

function RuleFields({
  index,
  kind,
  wording,
  collectionOptions,
}: {
  index: number;
  kind: ListKind;
  wording: RuleWording;
  collectionOptions: { value: string; label: string }[];
}) {
  const isCopy = wording.isCopy;
  const rule = useRuleEditorStore((state) => state.rules[index]);
  const setFilter = useRuleEditorStore((state) => state.setFilter);
  const setPriceMarketplace = useRuleEditorStore((state) => state.setPriceMarketplace);
  const setQuantity = useRuleEditorStore((state) => state.setQuantity);
  const setKeepPerCard = useRuleEditorStore((state) => state.setKeepPerCard);
  const setKeepPer = useRuleEditorStore((state) => state.setKeepPer);
  const setKeepFirst = useRuleEditorStore((state) => state.setKeepFirst);
  const countsCombine = useRuleEditorStore(
    (state) =>
      state.rules.length > 1 &&
      (state.ruleCombine === "count-sum" || state.ruleCombine === "count-max"),
  );
  const setNetOwned = useRuleEditorStore((state) => state.setNetOwned);
  const setCountSpecialVersions = useRuleEditorStore((state) => state.setCountSpecialVersions);
  const setCollectionScope = useRuleEditorStore((state) => state.setCollectionScope);

  if (!rule) {
    return null;
  }
  const collectionsIncluded = rule.collectionIds ?? [];

  return (
    <>
      <RuleFilterEditor
        value={rule.filter}
        onChange={(next) => setFilter(index, next)}
        priceMarketplace={rule.priceMarketplace}
        onPriceMarketplaceChange={(next: Marketplace) => setPriceMarketplace(index, next)}
        readsCopies={isCopy}
      />

      {isCopy && (
        <FilterRow label={m.lists_rule_collections_label()}>
          <MultiSelectCombobox
            triggerStyle="button"
            triggerClassName={CONTROL_WIDTH}
            placeholder={m.lists_rule_collections_placeholder()}
            label={m.lists_rule_collections_label()}
            options={collectionOptions}
            selected={collectionsIncluded}
            excluded={rule.collectionIdsExclude}
            sign={dimensionSign(collectionsIncluded, rule.collectionIdsExclude)}
            onSignedToggle={(toggled, sign) => {
              const next = toggleSignedValue(
                collectionsIncluded,
                rule.collectionIdsExclude,
                toggled,
                sign,
              );
              setCollectionScope(index, next.included, next.excluded);
            }}
            onSignFlip={() => {
              const next = flipSignedValues(collectionsIncluded, rule.collectionIdsExclude);
              setCollectionScope(index, next.included, next.excluded);
            }}
          />
        </FilterRow>
      )}

      {isCopy && (
        <FilterRow label={wording.groupLabel}>
          <SimpleSelect
            items={keepPerOptions()}
            value={rule.keepPer}
            onChange={(next) => setKeepPer(index, next as TradeKeepPer)}
            label={wording.groupLabel}
            className={CONTROL_WIDTH}
          />
        </FilterRow>
      )}

      <FilterRow label={wording.quantityLabel(rule.keepPer)}>
        <QuantityControl
          value={isCopy ? rule.keepPerCard : rule.quantity}
          onChange={(next) => (isCopy ? setKeepPerCard(index, next) : setQuantity(index, next))}
        />
      </FilterRow>
      <p className="text-muted-foreground -mt-1 text-sm">{wording.quantityHint(rule.keepPer)}</p>

      {isCopy && (
        <FilterRow
          label={wording.pin.firstLabel}
          hint={
            countsCombine
              ? `${wording.pin.firstHint} ${m.lists_rule_keep_first_overlap_hint()}`
              : wording.pin.firstHint
          }
        >
          <SimpleSelect
            items={keepFirstOptions()}
            value={rule.keepFirst}
            onChange={(next) => setKeepFirst(index, next as TradeKeepFirst)}
            label={wording.pin.firstLabel}
            className={CONTROL_WIDTH}
          />
        </FilterRow>
      )}

      {!isCopy && (
        <FilterRow label={m.lists_rule_net_owned_label()} hint={netOwnedHint(rule.filter.price)}>
          <Switch
            aria-label={m.lists_rule_net_owned_label()}
            checked={rule.netOwned}
            onCheckedChange={(next) => setNetOwned(index, next)}
          />
        </FilterRow>
      )}

      {!isCopy && kind === "card" && rule.netOwned && rule.filter.isStandard === true && (
        <FilterRow
          label={m.lists_rule_count_special_label()}
          hint={m.lists_rule_count_special_hint()}
        >
          <Switch
            aria-label={m.lists_rule_count_special_label()}
            checked={rule.countSpecialVersions}
            onCheckedChange={(next) => setCountSpecialVersions(index, next)}
          />
        </FilterRow>
      )}

      <RuleExceptions
        index={index}
        kind={kind}
        isCopy={isCopy}
        excludeIds={rule.excludeIds}
        keepCopyIds={rule.keepCopyIds}
        pinWording={wording.pin}
      />
    </>
  );
}
