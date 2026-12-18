import type { RuleEvalContext } from "@openrift/shared/list-rule-eval";
import { ruleCopiesForIntent } from "@openrift/shared/list-rule-eval";
import type { ListIntent } from "@openrift/shared/types/api/list";

import { useCards } from "@/features/cards/hooks/use-cards";
import { useCatalogSearchVocabulary } from "@/features/cards/hooks/use-catalog-search-vocabulary";
import { usePrices } from "@/features/cards/hooks/use-prices";
import { useCopies } from "@/features/collections/hooks/use-copies";
import { useCustomTagAssignments } from "@/features/collections/hooks/use-custom-tag-assignments";
import { useConditionOrder } from "@/features/collections/hooks/use-owned-copy-search";
import { ownedCopiesFromCopyList } from "@/features/lists/lib/rule-owned-copies";
import { useEnumOrders } from "@/hooks/use-enums";
import { useKeywordReverseMap } from "@/hooks/use-keyword-reverse-map";
import { useGlobalLegality } from "@/hooks/use-viewer-legality";

/** Personal copies only, like the server's `ownedRowsForUser`; undefined while copies load. */
export function useCopyRuleEvalContext(intent: ListIntent): RuleEvalContext | undefined {
  const { allPrintings, printingsById } = useCards();
  const customTagAssignments = useCustomTagAssignments();
  const { orders } = useEnumOrders();
  const conditions = useConditionOrder();
  const priceLookup = usePrices();
  const vocabulary = useCatalogSearchVocabulary();
  const keywordReverseMap = useKeywordReverseMap();
  const legality = useGlobalLegality();
  const copiesStore = useCopies();
  if (!copiesStore.isReady) {
    return undefined;
  }
  return {
    catalog: allPrintings,
    ownedCopies: ruleCopiesForIntent(
      intent,
      ownedCopiesFromCopyList(copiesStore.data, printingsById),
    ),
    customTagAssignments,
    enumOrders: { ...orders, conditions },
    priceLookup,
    vocabulary,
    keywordReverseMap,
    legality,
  };
}
