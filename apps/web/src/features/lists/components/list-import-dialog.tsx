import { ParaglideMessage } from "@inlang/paraglide-js-react";

import { PROSE_MARKUP } from "@/components/message-markup";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ListImportInputStep,
  ListImportPreviewStep,
} from "@/features/lists/components/list-import-steps";
import { useListImportFlow } from "@/features/lists/hooks/use-list-import-flow";
import type { ImportableListKind } from "@/features/lists/lib/list-import-payload";
import { m } from "@/paraglide/messages.js";

interface ListImportDialogProps {
  listId: string;
  listKind: ImportableListKind;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ListImportDialog({ listId, listKind, open, onOpenChange }: ListImportDialogProps) {
  const flow = useListImportFlow(listId, listKind, () => onOpenChange(false));

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      flow.reset();
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{m.lists_import_title()}</DialogTitle>
          <DialogDescription>
            <ParaglideMessage message={m.lists_import_paste} markup={PROSE_MARKUP} />{" "}
            {listKind === "printing" ? m.lists_import_hint_printing() : m.lists_import_hint_card()}
          </DialogDescription>
        </DialogHeader>

        {flow.step === "input" ? (
          <ListImportInputStep
            rawText={flow.rawText}
            onTextChange={flow.handleRawTextChange}
            onParse={flow.handleParse}
            onFileUpload={flow.handleFileUpload}
            fileRef={flow.fileRef}
            parseErrors={flow.parseErrors}
          />
        ) : (
          <ListImportPreviewStep
            matchedEntries={flow.matchedEntries}
            allPrintings={flow.allPrintings}
            rowCount={flow.rowCount}
            parseErrors={flow.parseErrors}
            skippedIndices={flow.skippedIndices}
            expandedIndices={flow.expandedIndices}
            readyCount={flow.readyCount}
            toVerifyCount={flow.toVerifyCount}
            needsAttentionCount={flow.needsAttentionCount}
            importableCount={flow.importableCount}
            skippedCount={flow.skippedCount}
            totalCards={flow.totalCards}
            isImporting={flow.isImporting}
            onResolve={flow.handleResolve}
            onSkip={flow.handleSkip}
            onUnskip={flow.handleUnskip}
            onToggleExpand={flow.handleToggleExpand}
            onImport={() => void flow.handleImport()}
            onBack={flow.handleBack}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
