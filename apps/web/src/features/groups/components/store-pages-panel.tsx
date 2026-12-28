import { Link } from "@tanstack/react-router";

import { SettingsSection } from "@/components/layout/settings-section";
import { Button } from "@/components/ui/button";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { TextLink } from "@/components/ui/text-link";
import {
  useConfirmGroupStorePage,
  useGroupStorePages,
  useRemoveGroupStorePage,
} from "@/features/stores/hooks/use-store-management";
import { m } from "@/paraglide/messages.js";

/** Stores that show this group on their page, or asked to. Only the group's owner decides. */
export function StorePagesPanel({ slug }: { slug: string }) {
  const { data } = useGroupStorePages(slug);
  const confirm = useConfirmGroupStorePage();
  const remove = useRemoveGroupStorePage();
  const isBusy = confirm.isPending || remove.isPending;

  if (data.items.length === 0) {
    return null;
  }
  return (
    <SettingsSection
      title={m.groups_store_pages_title()}
      description={m.groups_store_pages_description()}
    >
      <RowList>
        {data.items.map((store) => (
          <RowListItem key={store.storeId} className="flex-wrap justify-between">
            {store.storeSlug === null ? (
              <span className="font-medium">{store.storeName}</span>
            ) : (
              <TextLink
                variant="inherit"
                className="font-medium"
                render={<Link to="/stores/$slug" params={{ slug: store.storeSlug }} />}
              >
                {store.storeName}
              </TextLink>
            )}
            <span className="flex gap-2">
              {!store.isConfirmed && (
                <Button
                  size="sm"
                  disabled={isBusy}
                  pending={confirm.isPending && confirm.variables.storeId === store.storeId}
                  onClick={() => confirm.mutate({ slug, storeId: store.storeId })}
                >
                  {m.groups_store_pages_allow()}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                disabled={isBusy}
                pending={remove.isPending && remove.variables.storeId === store.storeId}
                onClick={() => remove.mutate({ slug, storeId: store.storeId })}
              >
                {store.isConfirmed ? m.groups_store_pages_remove() : m.groups_store_pages_decline()}
              </Button>
            </span>
          </RowListItem>
        ))}
      </RowList>
    </SettingsSection>
  );
}
