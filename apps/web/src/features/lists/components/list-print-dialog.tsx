import type { ListEntryDetailResponse } from "@openrift/shared/types/api/list";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProxyPrintPanel } from "@/features/decks/components/proxy-print-panel";
import { proxyPrintEntries } from "@/features/lists/lib/list-entries";
import { m } from "@/paraglide/messages.js";

interface ListPrintDialogProps {
  listId: string;
  listName: string;
  entries: readonly ListEntryDetailResponse[];
  onOpenChange: (open: boolean) => void;
}

export function ListPrintDialog({ listId, listName, entries, onOpenChange }: ListPrintDialogProps) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.decks_dialog_print_title_proxies()}</DialogTitle>
          <DialogDescription>{m.lists_page_print_proxies_description()}</DialogDescription>
        </DialogHeader>
        <ProxyPrintPanel
          cards={proxyPrintEntries(entries)}
          source={{ name: listName, id: listId, kind: "list" }}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
