import { sideKey } from "@openrift/shared/printing-side";
import type {
  ListEntryDetailResponse,
  ListIntent,
  ListKind,
} from "@openrift/shared/types/api/list";
import type { Currency, TradePreference } from "@openrift/shared/types/api/trade-preferences";

import type { TableRowSlotProps } from "@/features/cards/components/card-table";
import { useCardRowDispatch } from "@/features/cards/stores/card-row-actions-store";
import { TradePreferencePill } from "@/features/groups/components/trade-preference-pill";
import { TradeStatusChip } from "@/features/groups/components/trade-status-chip";
import { ListEntryTableActions } from "@/features/lists/components/list-entry-table-actions";
import { RuleSourceBadge } from "@/features/lists/components/rule-source-badge";
import { ruleBadgeAction } from "@/features/lists/hooks/rule-entry-actions";
import { manualQuantity } from "@/features/lists/lib/list-entry-writes";
import type { ListTradeIndex } from "@/features/lists/lib/list-trade-status";
import { listEntryTrades, listEntryTradeStatus } from "@/features/lists/lib/list-trade-status";
import { StoreOnListChip } from "@/features/stores/components/store-on-list-chip";
import type { StoreListIndex } from "@/features/stores/lib/stores-on-lists";
import { listEntryStoreHits } from "@/features/stores/lib/stores-on-lists";

interface ListActionsCellProps extends TableRowSlotProps {
  kind: ListKind;
  intent: ListIntent;
  entryByItemId: Map<string, ListEntryDetailResponse>;
  entriesBySideKey: Map<string, ListEntryDetailResponse[]>;
  tradeIndex: ListTradeIndex;
  storeIndex: StoreListIndex;
  supportsTradePrefs: boolean;
  listTradeDefaults: TradePreference;
  listCurrency: Currency | null;
  onEditTradePref: (entryId: string) => void;
  onRemoveEntry: (entryId: string, cardName: string) => void;
  onQuantityStep: (entryId: string, delta: number) => void;
  onTakeOff?: (entryId: string) => void;
  isRemovePendingFor: (entryId: string) => boolean;
  isQuantityPendingFor: (entryId: string) => boolean;
}

export function ListActionsCell({
  printing,
  itemId,
  kind,
  intent,
  entryByItemId,
  entriesBySideKey,
  tradeIndex,
  storeIndex,
  supportsTradePrefs,
  listTradeDefaults,
  listCurrency,
  onEditTradePref,
  onRemoveEntry,
  onQuantityStep,
  onTakeOff,
  isRemovePendingFor,
  isQuantityPendingFor,
}: ListActionsCellProps) {
  const { dispatchDropFromRule } = useCardRowDispatch();
  if (!printing || !itemId) {
    return null;
  }
  const entry = entryByItemId.get(itemId) ?? entriesBySideKey.get(sideKey(printing))?.[0];
  if (!entry) {
    return null;
  }
  const tradeStatus = listEntryTradeStatus(entry, tradeIndex);
  const storeHits = listEntryStoreHits(entry, intent, storeIndex);
  const tradeChip = (
    <>
      {tradeStatus && (
        <TradeStatusChip
          annotation={tradeStatus}
          trades={listEntryTrades(tradeStatus, tradeIndex)}
          detail={entry.kind === "copy" ? "word" : "label"}
        />
      )}
      {storeHits && <StoreOnListChip found={storeHits} detail="full" />}
    </>
  );
  // Rule-derived entries have no list_entries row, so they can only be
  // excluded, never edited or removed.
  if (entry.id === null) {
    return (
      <div className="flex items-center gap-2">
        <RuleSourceBadge
          quantity={kind === "copy" ? undefined : entry.ruleQuantity}
          {...ruleBadgeAction(entry, intent, dispatchDropFromRule)}
        />
        {tradeChip}
      </div>
    );
  }
  const entryId = entry.id;
  const tradePill = supportsTradePrefs ? (
    <TradePreferencePill
      override={entry.tradeOverride}
      listDefault={listTradeDefaults}
      currency={listCurrency}
      isOverridden={
        entry.tradeOverride.pricePref !== null ||
        entry.tradeOverride.priceAbsoluteCents !== null ||
        entry.tradeOverride.tradeType !== null
      }
      onEdit={() => onEditTradePref(entryId)}
    />
  ) : null;
  const manualPart = manualQuantity(entry);
  return (
    <div className="flex items-center gap-2">
      {entry.ruleQuantity > 0 && (
        <RuleSourceBadge quantity={kind === "copy" ? undefined : entry.ruleQuantity} />
      )}
      {tradePill}
      {tradeChip}
      {kind === "copy" ? (
        <ListEntryTableActions
          showQuantity={false}
          onTakeOff={() => onTakeOff?.(entryId)}
          isRemovePending={isRemovePendingFor(entryId)}
        />
      ) : (
        <ListEntryTableActions
          showQuantity
          quantity={manualPart}
          onIncrement={() => onQuantityStep(entryId, 1)}
          onDecrement={() => onQuantityStep(entryId, -1)}
          onRemove={() => onRemoveEntry(entryId, entry.cardName)}
          isQuantityPending={isQuantityPendingFor(entryId)}
          isRemovePending={isRemovePendingFor(entryId)}
        />
      )}
    </div>
  );
}
