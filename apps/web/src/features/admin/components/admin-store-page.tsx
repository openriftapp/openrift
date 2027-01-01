import { STORE_PRO_START_SETTING } from "@openrift/shared/store-pro";
import type { AdminStoreDetailResponse } from "@openrift/shared/types/api/admin-store";
import { useDebouncedValue } from "@tanstack/react-pacer";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ComboboxPicker } from "@/components/combobox-picker";
import { ConfirmActionButton, ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { SettingsRow } from "@/components/layout/settings-row";
import { SettingsSection } from "@/components/layout/settings-section";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { Switch } from "@/components/ui/switch";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { STORE_SOURCE_LABELS } from "@/features/admin/components/admin-store-brief";
import { AdminStoreFactsForm } from "@/features/admin/components/admin-store-facts-form";
import {
  useAdminStore,
  useAdminStores,
  useMergeStores,
  useSetStoreProPaidUntil,
  useSplitStore,
  useUpdateStoreFacts,
  useUpdateStoreVisibility,
} from "@/features/admin/hooks/use-admin-stores";
import { runReportedMutation } from "@/lib/run-reported-mutation";

const SEARCH_WAIT_MS = 200;

export function AdminStorePage({ slug }: { slug: string }) {
  const { data } = useAdminStore(slug);
  return (
    <div className="flex max-w-2xl flex-col gap-10">
      <AdminPageTopBar
        title={data.name}
        actions={
          data.isHidden ? undefined : (
            <Link
              to="/stores/$slug"
              params={{ slug: data.slug }}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Open public page
            </Link>
          )
        }
      />
      <Facts data={data} />
      <VisibilitySection data={data} />
      {data.storePro !== null && (
        <StoreProSection slug={data.slug} storePro={data.storePro} usage={data.usage} />
      )}
      <Records data={data} />
      <MergeSection data={data} />
    </div>
  );
}

function Facts({ data }: { data: AdminStoreDetailResponse }) {
  const update = useUpdateStoreFacts();
  const { facts } = data;

  if (data.records.length === 0) {
    return (
      <SettingsSection title="Facts">
        <AdminStoreFactsForm
          facts={facts}
          submitLabel="Save"
          isPending={update.isPending}
          error={update.error}
          onSubmit={(next) =>
            void runReportedMutation(async () => {
              await update.mutateAsync({ slug: data.slug, ...next });
              toast.success("Store saved");
            })
          }
        />
      </SettingsSection>
    );
  }
  return (
    <SettingsSection
      title="Facts"
      description="Taken from the event platforms every day, so they can only be changed there."
    >
      <p className="whitespace-pre-line">{facts.address}</p>
      <p className="text-muted-foreground">
        {[facts.website, data.organizationName && `Managed by ${data.organizationName}`]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </SettingsSection>
  );
}

function VisibilitySection({ data }: { data: AdminStoreDetailResponse }) {
  const update = useUpdateStoreVisibility();
  return (
    <SettingsSection
      title="Visibility"
      description="For private organizers who ask for it. The street address then disappears everywhere, also from archived events. Showing it again brings it back there within a few minutes."
    >
      <SettingsRow label="Hide the page" htmlFor="store-hidden">
        <Switch
          id="store-hidden"
          checked={data.isHidden}
          disabled={update.isPending}
          onCheckedChange={(isHidden: boolean) => update.mutate({ slug: data.slug, isHidden })}
        />
      </SettingsRow>
      <SettingsRow label="Hide the address" htmlFor="store-address-hidden">
        <Switch
          id="store-address-hidden"
          checked={data.isAddressHidden}
          disabled={update.isPending}
          onCheckedChange={(isAddressHidden: boolean) =>
            update.mutate({ slug: data.slug, isAddressHidden })
          }
        />
      </SettingsRow>
    </SettingsSection>
  );
}

const STORE_PRO_TEXT = {
  "not-started": "Every store has Store Pro until its start day.",
  trial: "In the three free months.",
  paid: "Paid.",
  free: "On the free plan.",
} as const;

const USAGE_TEXT = {
  "demand-open": "opened",
  "demand-export": "downloaded",
  "demand-offerers": "looked who offers",
  "demand-sell": "card put up for sale",
  "demand-buy": "card added to buy",
} as const;

function StoreProSection({
  slug,
  storePro,
  usage,
}: {
  slug: string;
  storePro: NonNullable<AdminStoreDetailResponse["storePro"]>;
  usage: AdminStoreDetailResponse["usage"];
}) {
  const update = useSetStoreProPaidUntil();
  const [paidUntil, setPaidUntil] = useState(storePro.paidUntil ?? "");
  return (
    <SettingsSection
      title="Store Pro"
      description={`The start day for all stores is the site setting "${STORE_PRO_START_SETTING}" with the scope "api", as YYYY-MM-DD. While it is missing, nothing is locked.`}
    >
      <p>
        {STORE_PRO_TEXT[storePro.status]}
        {storePro.lastDay !== null && ` Last day: ${storePro.lastDay}.`}
      </p>
      <SettingsRow label="Paid until" htmlFor="store-pro-paid-until">
        {/* A form, because the browser then refuses a half-typed day, which reads as empty. */}
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            update.mutate({ slug, paidUntil: paidUntil || null });
          }}
        >
          <Input
            id="store-pro-paid-until"
            type="date"
            value={paidUntil}
            onChange={(event) => setPaidUntil(event.target.value)}
          />
          <Button
            type="submit"
            variant="outline"
            disabled={paidUntil === (storePro.paidUntil ?? "")}
            pending={update.isPending}
          >
            Save
          </Button>
        </form>
      </SettingsRow>
      <p className="text-muted-foreground">
        {usage.length === 0
          ? "The demand view was not used in the last 30 days."
          : `Demand view in the last 30 days: ${usage
              .map(({ action, days, count }) => `${USAGE_TEXT[action]} ${count}× on ${days} d`)
              .join(", ")}.`}
      </p>
    </SettingsSection>
  );
}

function Records({ data }: { data: AdminStoreDetailResponse }) {
  const split = useSplitStore();
  const navigate = useNavigate();
  if (data.records.length === 0) {
    return null;
  }
  return (
    <SettingsSection title="Platform records">
      <RowList variant="divided">
        {data.records.map((record) => (
          <RowListItem
            key={`${record.source} ${record.sourceId}`}
            className="items-start justify-between gap-4"
          >
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-medium">{record.name}</span>
              <span className="text-muted-foreground text-sm">
                {STORE_SOURCE_LABELS[record.source]} · {record.sourceId}
              </span>
              <span className="text-muted-foreground text-sm">{record.address}</span>
              <span className="text-muted-foreground text-sm break-all">
                {[record.website, record.email].filter(Boolean).join(" · ")}
              </span>
            </span>
            {(data.records.length > 1 || data.isManaged) && (
              <ConfirmActionButton
                title={`Give "${record.name}" its own store?`}
                description="Its events move with it, and matching never joins the two again."
                confirmLabel="Split off"
                destructive={false}
                onConfirm={async () => {
                  const { slug } = await split.mutateAsync({
                    slug: data.slug,
                    source: record.source,
                    sourceId: record.sourceId,
                  });
                  await navigate({ to: "/admin/stores/$slug", params: { slug } });
                }}
                trigger={<Button size="sm" variant="outline" />}
              >
                Split off
              </ConfirmActionButton>
            )}
          </RowListItem>
        ))}
      </RowList>
    </SettingsSection>
  );
}

function MergeSection({ data }: { data: AdminStoreDetailResponse }) {
  const merge = useMergeStores();
  const navigate = useNavigate();
  const [term, setTerm] = useState("");
  const [query] = useDebouncedValue(term.trim(), { wait: SEARCH_WAIT_MS });
  const [other, setOther] = useState<string | null>(null);
  const search = useAdminStores(query, "all");
  const options = (search.data?.items ?? [])
    .filter((store) => store.slug !== data.slug)
    .map((store) => ({
      value: store.slug,
      label: store.name,
      detail: store.address,
    }));
  const otherName = options.find((option) => option.value === other)?.label ?? other;

  async function confirm() {
    if (other === null) {
      return;
    }
    const isMerged = await runReportedMutation(async () => {
      const { slug } = await merge.mutateAsync({ slug: data.slug, intoSlug: other });
      toast.success("Stores merged");
      await navigate({ to: "/admin/stores/$slug", params: { slug } });
    });
    if (isMerged) {
      setOther(null);
    }
  }

  return (
    <SettingsSection
      title="Merge"
      description="Moves everything into the store you pick. The address of this page then leads there."
    >
      <ComboboxPicker
        aria-label="Store to merge into"
        placeholder="Choose the store to keep"
        searchPlaceholder="Search by name or address"
        emptyText={search.isError ? "The search failed." : "No stores found."}
        hint={term.trim() === "" ? "Type a name or address" : undefined}
        loading={query !== "" && search.isPending}
        filter="none"
        query={term}
        onQueryChange={setTerm}
        options={options}
        value={null}
        onChange={setOther}
      />
      <ConfirmActionDialog
        open={other !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setOther(null);
          }
        }}
        title={`Merge ${data.name} into ${otherName ?? ""}?`}
        description="If only this store has an owner, the merge goes the other way round and this one stays."
        confirmLabel="Merge"
        isPending={merge.isPending}
        onConfirm={() => void confirm()}
      />
    </SettingsSection>
  );
}
