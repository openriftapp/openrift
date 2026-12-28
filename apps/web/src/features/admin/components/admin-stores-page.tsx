import type {
  AdminStoreDuplicatesResponse,
  AdminStoreFilter,
} from "@openrift/shared/types/api/admin-store";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { SettingsSection } from "@/components/layout/settings-section";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { AdminStoreBriefText } from "@/features/admin/components/admin-store-brief";
import { AdminStoreFactsForm } from "@/features/admin/components/admin-store-facts-form";
import { DebouncedSearchInput } from "@/features/admin/components/debounced-search-input";
import {
  useAdminStoreDuplicates,
  useAdminStores,
  useCreateStore,
  useMarkStoresDifferent,
  useMergeStores,
} from "@/features/admin/hooks/use-admin-stores";
import { ADMIN_STORE_FILTERS } from "@/features/admin/lib/admin-search-values";
import { runReportedMutation } from "@/lib/run-reported-mutation";

const FILTER_LABELS: Record<AdminStoreFilter, string> = {
  all: "All",
  hidden: "Hidden",
  manual: "Added by hand",
  managed: "Managed",
};

const routeApi = getRouteApi("/_app/_authenticated/admin/stores");

export function AdminStoresPage() {
  const { q = "", filter = "all" } = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const { data, isError } = useAdminStores(q, filter);
  const isListing = q !== "" || filter !== "all";

  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <AdminPageTopBar title="Stores" actions={<CreateStoreButton />} />
      <SettingsSection title="Find a store">
        <div className="flex flex-wrap items-center gap-3">
          <DebouncedSearchInput
            urlValue={q}
            placeholder="Search by name, address or slug"
            className="w-80"
            onCommit={(value) =>
              void navigate({
                search: (previous) => ({ ...previous, q: value || undefined }),
                replace: true,
              })
            }
          />
          <SegmentedControl<AdminStoreFilter>
            aria-label="Filter"
            options={ADMIN_STORE_FILTERS.map((value) => ({
              value,
              label: FILTER_LABELS[value],
            }))}
            value={filter}
            onValueChange={(value) =>
              void navigate({
                search: (previous) => ({
                  ...previous,
                  filter: value === "all" ? undefined : value,
                }),
                replace: true,
              })
            }
          />
        </div>
        {isListing &&
          (isError ? (
            <p className="text-muted-foreground">The search failed.</p>
          ) : data === undefined ? (
            <Skeleton className="h-24 w-full" />
          ) : data.items.length === 0 ? (
            <EmptyState title="No stores found" />
          ) : (
            <RowList variant="divided">
              {data.items.map((store) => (
                <RowListItem key={store.slug}>
                  <AdminStoreBriefText store={store} />
                </RowListItem>
              ))}
            </RowList>
          ))}
      </SettingsSection>
      <Duplicates />
    </div>
  );
}

function Duplicates() {
  const { data, isError } = useAdminStoreDuplicates();
  return (
    <SettingsSection
      title={
        data === undefined ? "Possible duplicates" : `Possible duplicates (${data.items.length})`
      }
      description="Similar names at the same spot. Merging keeps the events, followers and old address of both."
    >
      {isError ? (
        <p className="text-muted-foreground">The suggestions could not be loaded.</p>
      ) : data === undefined ? (
        <Skeleton className="h-64 w-full" />
      ) : data.items.length === 0 ? (
        <EmptyState title="No open suggestions" />
      ) : (
        <RowList variant="divided">
          {data.items.map((pair) => (
            <DuplicateRow key={`${pair.a.slug} ${pair.b.slug}`} pair={pair} />
          ))}
        </RowList>
      )}
    </SettingsSection>
  );
}

function DuplicateRow({ pair }: { pair: AdminStoreDuplicatesResponse["items"][number] }) {
  const merge = useMergeStores();
  const markDifferent = useMarkStoresDifferent();
  const isBusy = merge.isPending || markDifferent.isPending;
  const bothManaged = pair.a.isManaged && pair.b.isManaged;

  async function keep(slug: string, other: string) {
    if (await runReportedMutation(() => merge.mutateAsync({ slug: other, intoSlug: slug }))) {
      toast.success("Stores merged");
    }
  }

  return (
    <RowListItem className="flex-col items-stretch gap-3">
      <div className="grid gap-4 sm:grid-cols-2">
        {[
          { store: pair.a, other: pair.b },
          { store: pair.b, other: pair.a },
        ].map(({ store, other }) => (
          <div key={store.slug} className="flex flex-col items-start gap-2">
            <AdminStoreBriefText store={store} />
            <Button
              variant="outline"
              size="sm"
              // Only the managed one of the two can stay.
              disabled={isBusy || bothManaged || (other.isManaged && !store.isManaged)}
              pending={merge.isPending && merge.variables.intoSlug === store.slug}
              onClick={() => void keep(store.slug, other.slug)}
            >
              Merge into this one
            </Button>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          disabled={isBusy}
          pending={markDifferent.isPending}
          onClick={() => markDifferent.mutate({ slug: pair.a.slug, otherSlug: pair.b.slug })}
        >
          Different stores
        </Button>
        <span className="text-muted-foreground text-sm">
          {pair.meters === null ? "No coordinates to compare" : `${pair.meters} m apart`}
        </span>
      </div>
    </RowListItem>
  );
}

function CreateStoreButton() {
  const create = useCreateStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        onClick={() => {
          create.reset();
          setOpen(true);
        }}
      >
        Add store
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add store</DialogTitle>
          </DialogHeader>
          <AdminStoreFactsForm
            submitLabel="Add store"
            isPending={create.isPending}
            error={create.error}
            onSubmit={(facts) =>
              void runReportedMutation(async () => {
                const { slug } = await create.mutateAsync(facts);
                await navigate({ to: "/admin/stores/$slug", params: { slug } });
              })
            }
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
