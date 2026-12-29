import {
  STORE_CARD_QUANTITY_MAX,
  STORE_CARD_STOCK_MAX,
  STORE_IMPORT_COPIES_MAX,
  STORE_IMPORT_LINES_MAX,
} from "@openrift/shared/contracts/store-cards";
import type { StoreImportMode } from "@openrift/shared/contracts/store-cards";
import type { StoreCardsResponse } from "@openrift/shared/types/api/store-cards";
import { useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { RadioGroup } from "@/components/ui/radio-group";
import { RadioOptionRow } from "@/components/ui/radio-option-row";
import { CatalogTailNote } from "@/features/cards/components/catalog-tail-note";
import { useCatalogTailStatus } from "@/features/cards/hooks/use-cards";
import { useImportReview } from "@/features/collections/hooks/use-import-review";
import type { ImportEntry } from "@/features/collections/lib/import-parsers";
import {
  ListImportInputStep,
  ListImportPreviewStep,
} from "@/features/lists/components/list-import-steps";
import { useImportBuying, useImportSelling } from "@/features/stores/hooks/use-store-cards";
import {
  buyLines,
  buyReplaceChanges,
  hasUnreadCondition,
  meansAnyVersion,
  overStockedPrinting,
  priceFromCell,
  sellLines,
  sellReplaceChanges,
} from "@/features/stores/lib/store-import";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

export type StoreListSide = "sell" | "buy";

export function StoreImportDialog({
  slug,
  side,
  data,
  onClose,
}: {
  slug: string;
  side: StoreListSide;
  data: StoreCardsResponse;
  onClose: () => void;
}) {
  const isSelling = side === "sell";
  const review = useImportReview({
    promoteSingleCard: isSelling ? false : meansAnyVersion,
    tieBreak: "cardName",
  });
  const catalogTail = useCatalogTailStatus();
  const importSelling = useImportSelling();
  const importBuying = useImportBuying();
  const [mode, setMode] = useState<StoreImportMode>("add");
  const [picked, setPicked] = useState<ReadonlySet<ImportEntry>>(new Set());
  const isPending = importSelling.isPending || importBuying.isPending;

  const { importableEntries, summary } = review;
  const selling = isSelling ? sellLines(importableEntries) : [];
  const buying = isSelling ? [] : buyLines(importableEntries, picked);
  const lineCount = selling.length + buying.length;
  const badPrices = importableEntries.filter(
    ({ entry }) => priceFromCell(entry.priceText) === undefined,
  );
  const leftOut =
    review.matchedEntries.length - importableEntries.length + review.parseErrors.length;
  const unreadConditions = isSelling
    ? importableEntries.filter((entry) => hasUnreadCondition(entry))
    : [];
  const proxyCount = isSelling ? importableEntries.length - selling.length : 0;
  const cutQuantities = isSelling
    ? 0
    : importableEntries.filter(({ entry }) => entry.quantity > STORE_CARD_QUANTITY_MAX).length;
  const cardCount = [...selling, ...buying].reduce((sum, line) => sum + line.quantity, 0);
  const listedCount = isSelling ? data.selling.length : data.buying.length;
  const overStocked = overStockedPrinting(data.selling, selling, mode);
  const overStockedCard = importableEntries.find(
    (entry) => entry.resolvedPrinting?.printingId === overStocked,
  );
  const limit =
    lineCount > STORE_IMPORT_LINES_MAX
      ? m.stores_import_too_long({ limit: STORE_IMPORT_LINES_MAX })
      : isSelling && cardCount > STORE_IMPORT_COPIES_MAX
        ? m.stores_import_too_many_cards({ limit: STORE_IMPORT_COPIES_MAX })
        : overStocked === undefined
          ? null
          : m.stores_import_too_many({
              limit: STORE_CARD_STOCK_MAX,
              card: overStockedCard?.entry.cardName ?? "",
            });
  const changes = isSelling
    ? sellReplaceChanges(data.selling, selling)
    : buyReplaceChanges(data.buying, buying);

  const warnings = [
    mode === "replace" && leftOut > 0 && m.stores_import_left_out({ count: leftOut }),
    badPrices.length > 0 &&
      m.stores_import_bad_prices({
        count: badPrices.length,
        example: badPrices[0]?.entry.priceText ?? "",
      }),
    unreadConditions.length > 0 &&
      m.stores_import_bad_conditions({
        count: unreadConditions.length,
        example: unreadConditions[0]?.entry.rawFields.Condition ?? "",
      }),
    proxyCount > 0 && m.stores_import_proxies({ count: proxyCount }),
    cutQuantities > 0 &&
      m.stores_import_cut_quantities({ count: cutQuantities, limit: STORE_CARD_QUANTITY_MAX }),
  ].filter((warning) => warning !== false);

  async function submit() {
    if (lineCount === 0 || limit !== null) {
      return;
    }
    const expected = mode === "replace" ? changes : undefined;
    const isSaved = await runReportedMutation(() =>
      isSelling
        ? importSelling.mutateAsync({ slug, mode, expected, lines: selling })
        : importBuying.mutateAsync({ slug, mode, expected, lines: buying }),
    );
    if (isSaved) {
      toast.success(m.stores_import_done());
      onClose();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {isSelling ? m.stores_import_sell_title() : m.stores_import_buy_title()}
          </DialogTitle>
          <DialogDescription>{m.stores_import_description()}</DialogDescription>
        </DialogHeader>
        {catalogTail.status === "complete" ? (
          review.step === "input" ? (
            <ListImportInputStep
              rawText={review.rawText}
              onTextChange={(text) => review.setRawText(text)}
              onParse={review.handleParse}
              onFileUpload={review.handleFileUpload}
              fileRef={review.fileRef}
              parseErrors={review.parseErrors}
            />
          ) : (
            <ListImportPreviewStep
              matchedEntries={review.matchedEntries}
              allPrintings={review.allPrintings}
              rowCount={review.rowCount}
              parseErrors={review.parseErrors}
              skippedIndices={review.skippedIndices}
              expandedIndices={review.expandedIndices}
              readyCount={summary.readyCount}
              toVerifyCount={summary.toVerifyCount}
              needsAttentionCount={summary.needsAttentionCount}
              importableCount={limit === null ? lineCount : 0}
              skippedCount={review.skippedCount}
              totalCards={cardCount}
              isImporting={isPending}
              onResolve={(index, printing) => {
                const line = review.matchedEntries[index]?.entry;
                if (line !== undefined) {
                  setPicked((prev) => new Set([...prev, line]));
                }
                review.handleResolve(index, printing);
              }}
              onSkip={review.handleSkip}
              onUnskip={review.handleUnskip}
              onToggleExpand={review.handleToggleExpand}
              onImport={() => void submit()}
              onBack={() => review.setStep("input")}
              submitLabel={mode === "replace" ? m.stores_import_replace_button() : undefined}
            >
              {listedCount > 0 && (
                <FieldSet>
                  <FieldLegend variant="label">{m.stores_import_mode()}</FieldLegend>
                  <RadioGroup
                    value={mode}
                    onValueChange={(value) => setMode(value === "replace" ? "replace" : "add")}
                    className="flex flex-col gap-1"
                  >
                    <RadioOptionRow
                      value="add"
                      title={m.stores_import_add()}
                      description={
                        isSelling
                          ? m.stores_import_add_sell_detail()
                          : m.stores_import_add_buy_detail()
                      }
                    />
                    <RadioOptionRow
                      value="replace"
                      title={m.stores_import_replace()}
                      description={m.stores_import_replace_detail(changes)}
                    />
                  </RadioGroup>
                </FieldSet>
              )}
              {warnings.map((warning) => (
                <Alert key={warning} variant="warning">
                  <AlertDescription>{warning}</AlertDescription>
                </Alert>
              ))}
              {limit !== null && (
                <Alert variant="destructive">
                  <AlertDescription>{limit}</AlertDescription>
                </Alert>
              )}
            </ListImportPreviewStep>
          )
        ) : (
          <CatalogTailNote
            status={catalogTail.status}
            retry={catalogTail.retry}
            loadingText={m.stores_cards_languages_loading()}
            failedText={m.stores_import_languages_failed()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
