import type { Currency, TradePreference } from "@openrift/shared/types/api/trade-preferences";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  BookOpenIcon,
  DownloadIcon,
  EllipsisVerticalIcon,
  LibraryBigIcon,
  PencilIcon,
  PrinterIcon,
  Share2Icon,
  SparklesIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { PageTopBarButton, PageTopBarIconButton } from "@/components/layout/page-top-bar";
import { TopBarSlotPortal } from "@/components/layout/top-bar-slot";
import { ProxyPrintPanel } from "@/components/proxy-print-panel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSidebar } from "@/components/ui/sidebar";
import { TextLink } from "@/components/ui/text-link";
import { useLibraryToggle } from "@/features/cards/stores/library-toggle-store";
import { LIST_KIND_ICON } from "@/features/lists/components/create-list-dialog";
import { DeleteListDialog } from "@/features/lists/components/delete-list-dialog";
import { ListEditDialog } from "@/features/lists/components/list-edit-dialog";
import { ListEntryBrowser } from "@/features/lists/components/list-entry-browser";
import type { ListMoveCopiesAction } from "@/features/lists/components/list-entry-browser";
import { ListExportDialog } from "@/features/lists/components/list-export-dialog";
import { ListHeader } from "@/features/lists/components/list-header";
import { ListImportDialog } from "@/features/lists/components/list-import-dialog";
import { ListShareDialog } from "@/features/lists/components/list-share-dialog";
import { RuleEditorDialog } from "@/features/lists/components/rule-editor-dialog";
import { useListEntryWritesPending } from "@/features/lists/hooks/use-list-entry-writes-pending";
import {
  useDeleteList,
  useListDetail,
  useRemoveListEntry,
  useUpdateList,
  useUpdateListEntry,
} from "@/features/lists/hooks/use-lists";
import { emptyStateCopy } from "@/features/lists/lib/list-entries";
import { m } from "@/paraglide/messages.js";

interface ListPageProps {
  listId: string;
}

export function ListPage({ listId }: ListPageProps) {
  const navigate = useNavigate();
  const { toggleSidebar } = useSidebar();
  const { data } = useListDetail(listId);

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [ruleOpen, setRuleOpen] = useState(false);

  const deleteList = useDeleteList();
  const removeEntry = useRemoveListEntry();
  const updateEntry = useUpdateListEntry();
  const updateList = useUpdateList();
  const entryWritePending = useListEntryWritesPending(listId, data.entries);

  const KindIcon = LIST_KIND_ICON[data.list.kind];
  const empty = emptyStateCopy(data.list.kind);

  // A "copy" only exists inside a collection, so copy-kind lists can't add
  // via the catalog; the toggle is hidden for them below.
  const [showLibrary, setShowLibrary] = useLibraryToggle("list");
  const showLibraryActive = showLibrary && data.list.kind !== "copy";

  const handleDelete = () => {
    deleteList.mutate(listId, {
      onSuccess: () => {
        setDeleteOpen(false);
        void navigate({ to: "/collections" });
      },
    });
  };

  const stepPending = (entryId: string) => entryWritePending(entryId, { countSteps: false });

  const handleRemoveEntry = (entryId: string, cardName: string) => {
    if (stepPending(entryId)) {
      return;
    }
    removeEntry.mutate(
      { listId, entryId },
      {
        onSuccess: () => toast.success(m.lists_page_entry_removed({ name: cardName })),
      },
    );
  };

  const handleQuantityStep = (entryId: string, quantityDelta: number) => {
    if (stepPending(entryId)) {
      return;
    }
    updateEntry.mutate({ listId, entryId, quantityDelta });
  };

  const handleTradeOverrideChange = (
    entryId: string,
    tradeOverride: TradePreference,
    listCurrencyToSet?: Currency,
  ) => {
    // Patch the list's currency first so the entry update below applies
    // against a list that already has one.
    if (listCurrencyToSet) {
      updateList.mutate({ listId, currency: listCurrencyToSet });
    }
    updateEntry.mutate({ listId, entryId, tradeOverride });
  };

  const entriesCount = data.entries.length;
  const activeRuleCount = data.list.rules.length;
  const canPrintProxies = data.list.intent === "wish" || data.list.intent === "organize";

  const renderTopBar = (selectActions: ReactNode = null, moveCopies?: ListMoveCopiesAction) => {
    const topBar = (
      <ListHeader
        list={data.list}
        entries={data.entries}
        attribution={{ kind: "none" }}
        onToggleSidebar={toggleSidebar}
        actions={
          <>
            {selectActions}
            <PageTopBarIconButton
              onClick={() => setShareOpen(true)}
              aria-label={m.lists_page_share()}
              className="sm:hidden"
            >
              <Share2Icon className="size-4" />
            </PageTopBarIconButton>
            <PageTopBarButton onClick={() => setShareOpen(true)} className="hidden sm:flex">
              <Share2Icon className="size-4" />
              {m.lists_page_share()}
            </PageTopBarButton>
            <DropdownMenu>
              <DropdownMenuTrigger render={<PageTopBarIconButton />}>
                <EllipsisVerticalIcon className="size-4" />
                <span className="sr-only">{m.lists_page_actions()}</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setEditOpen(true)}>
                  <PencilIcon className="size-4" />
                  {m.common_edit()}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setRuleOpen(true)}>
                  <SparklesIcon className="size-4" />
                  {m.lists_page_dynamic_rules()}
                  {activeRuleCount > 0 ? (
                    <span className="text-primary ml-auto pl-3 text-xs">{activeRuleCount}</span>
                  ) : null}
                </DropdownMenuItem>
                {data.list.kind === "copy" && (
                  <DropdownMenuItem
                    onClick={() => moveCopies?.onOpen()}
                    disabled={!moveCopies || moveCopies.count === 0}
                  >
                    <BookOpenIcon className="size-4" />
                    {m.lists_page_move_copies_to_collection()}
                  </DropdownMenuItem>
                )}
                {(data.list.kind === "card" || data.list.kind === "printing") && (
                  <DropdownMenuItem onClick={() => setImportOpen(true)}>
                    <UploadIcon className="size-4" />
                    {m.lists_page_import()}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => setExportOpen(true)}>
                  <DownloadIcon className="size-4" />
                  {m.lists_page_export()}
                </DropdownMenuItem>
                {canPrintProxies && (
                  <DropdownMenuItem
                    disabled={entriesCount === 0}
                    onClick={() => setPrintOpen(true)}
                  >
                    <PrinterIcon className="size-4" />
                    {m.decks_dialog_print_title_proxies()}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
                  <Trash2Icon className="size-4" />
                  {m.lists_page_delete_list()}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
    );

    return <TopBarSlotPortal>{topBar}</TopBarSlotPortal>;
  };

  const editDialog = (
    <ListEditDialog
      listId={listId}
      intent={data.list.intent}
      currentName={data.list.name}
      currentTradeDefaults={data.list.tradeDefaults}
      currentCurrency={data.list.currency}
      open={editOpen}
      onOpenChange={setEditOpen}
    />
  );

  const deleteDialog = (
    <DeleteListDialog
      open={deleteOpen}
      onOpenChange={setDeleteOpen}
      listName={data.list.name}
      kind={data.list.kind}
      entryCount={entriesCount}
      onConfirm={handleDelete}
      isPending={deleteList.isPending}
    />
  );

  const shareDialog = (
    <ListShareDialog
      listId={listId}
      listName={data.list.name}
      kind={data.list.kind}
      intent={data.list.intent}
      tradeDefaults={data.list.tradeDefaults}
      currency={data.list.currency}
      isPublic={data.list.isPublic}
      shareToken={data.list.shareToken}
      updatedAt={data.list.updatedAt}
      entries={data.entries}
      open={shareOpen}
      onOpenChange={setShareOpen}
    />
  );

  // Mounted only while open: it re-runs the grid's filter pass over every
  // entry, which would be wasted work on every quantity tick otherwise.
  const exportDialog = exportOpen && (
    <ListExportDialog
      listName={data.list.name}
      kind={data.list.kind}
      entries={data.entries}
      open
      onOpenChange={setExportOpen}
    />
  );

  // Mounted only while open: each reads with a suspense query, and a
  // mounted-but-closed dialog would suspend into the page's own boundary.
  const importDialog = importOpen &&
    (data.list.kind === "card" || data.list.kind === "printing") && (
      <ListImportDialog
        listId={listId}
        listKind={data.list.kind}
        open={importOpen}
        onOpenChange={setImportOpen}
      />
    );

  // Mounted only while open so its catalog/collections queries are paid on
  // demand, not on every list view.
  const ruleDialog = ruleOpen && (
    <RuleEditorDialog
      listId={listId}
      intent={data.list.intent}
      kind={data.list.kind}
      currentRules={data.list.rules}
      currentRuleCombine={data.list.ruleCombine}
      currentRulesVersion={data.list.rulesVersion}
      open
      onOpenChange={setRuleOpen}
    />
  );

  // When the library is shown we fall through to the browser even with zero
  // entries, since the grid renders the whole catalog so the user can start adding.
  const canShowLibrary = data.list.kind !== "copy";
  const body =
    entriesCount === 0 && !showLibraryActive ? (
      <>
        {renderTopBar()}
        <EmptyState
          className="flex-1"
          icon={KindIcon}
          title={empty.title}
          description={
            <>
              {activeRuleCount > 0
                ? m.lists_page_empty_no_rule_matches()
                : m.lists_page_empty_rules_pitch()}{" "}
              {empty.description}{" "}
              <TextLink render={<Link to="/help/$slug" params={{ slug: "lists" }} />}>
                {m.lists_page_empty_learn_link()}
              </TextLink>
            </>
          }
        >
          <Button onClick={() => setRuleOpen(true)}>
            <SparklesIcon />
            {activeRuleCount > 0 ? m.lists_page_edit_rules() : m.lists_page_setup_rules()}
          </Button>
          {canShowLibrary && (
            <Button variant="outline" onClick={() => setShowLibrary(true)}>
              <LibraryBigIcon />
              {m.lists_page_show_library()}
            </Button>
          )}
        </EmptyState>
      </>
    ) : (
      <ListEntryBrowser
        listId={listId}
        kind={data.list.kind}
        intent={data.list.intent}
        listTradeDefaults={data.list.tradeDefaults}
        listCurrency={data.list.currency}
        rules={data.list.rules}
        ruleCombine={data.list.ruleCombine}
        entries={data.entries}
        renderTopBar={renderTopBar}
        showLibrary={showLibraryActive}
        onToggleShowLibrary={() => setShowLibrary((prev) => !prev)}
        onRemoveEntry={handleRemoveEntry}
        onQuantityStep={handleQuantityStep}
        onTradeOverrideChange={handleTradeOverrideChange}
        isRemovePendingFor={(entryId) =>
          removeEntry.isPending && removeEntry.variables?.entryId === entryId
        }
        isQuantityPendingFor={stepPending}
      />
    );

  return (
    <>
      {body}
      {editDialog}
      {deleteDialog}
      {shareDialog}
      {exportDialog}
      {printOpen && canPrintProxies && (
        <Dialog open onOpenChange={setPrintOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{m.decks_dialog_print_title_proxies()}</DialogTitle>
              <DialogDescription>{m.lists_page_print_proxies_description()}</DialogDescription>
            </DialogHeader>
            <ProxyPrintPanel
              cards={data.entries.map((entry) =>
                entry.kind === "card"
                  ? { cardId: entry.cardId, preferredPrintingId: null, quantity: entry.quantity }
                  : { printingId: entry.printingId, quantity: entry.quantity },
              )}
              source={{ name: data.list.name, id: listId, kind: "list" }}
              onDone={() => setPrintOpen(false)}
            />
          </DialogContent>
        </Dialog>
      )}
      {importDialog}
      {ruleDialog}
    </>
  );
}
