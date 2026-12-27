import { formatDayTimeLocal } from "@openrift/shared/format-date";
import type { FriendGroupShopSearchResult } from "@openrift/shared/types/api/friend-group";
import { Link } from "@tanstack/react-router";
import { PlusIcon, StoreIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { ComboboxPicker } from "@/components/combobox-picker";
import { SettingsSection } from "@/components/layout/settings-section";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { TextLink } from "@/components/ui/text-link";
import {
  SHOP_SEARCH_MIN_LENGTH,
  useFriendGroupShops,
  useFriendGroupShopSearch,
  useLinkFriendGroupShop,
  useUnlinkFriendGroupShop,
} from "@/features/groups/hooks/use-friend-group-shops";
import { m } from "@/paraglide/messages.js";

export function ShopsPanel({ slug }: { slug: string }) {
  const { data } = useFriendGroupShops(slug);
  const unlink = useUnlinkFriendGroupShop();
  const atLimit = data.items.length >= data.limit;

  return (
    <SettingsSection
      id="shops"
      className="scroll-mt-28"
      title={
        <span className="flex items-center gap-2">
          <StoreIcon className="size-4" />
          {m.groups_shops_panel_title()}
        </span>
      }
      description={m.groups_shops_panel_description()}
    >
      {data.items.length > 0 ? (
        <RowList>
          {data.items.map((shop) => (
            <RowListItem key={shop.storeId} className="items-start justify-between">
              <div className="flex min-w-0 flex-col gap-0.5">
                {shop.storeSlug === null ? (
                  <span className="font-medium">{shop.name}</span>
                ) : (
                  <TextLink
                    variant="inherit"
                    className="self-start font-medium"
                    render={<Link to="/stores/$slug" params={{ slug: shop.storeSlug }} />}
                  >
                    {shop.name}
                  </TextLink>
                )}
                {shop.location ? (
                  <span className="text-muted-foreground text-sm">{shop.location}</span>
                ) : null}
                <span className="text-muted-foreground text-xs">
                  {shop.nextEventAt === null
                    ? m.groups_shops_nothing_next_weeks()
                    : m.groups_shops_next_event({
                        when: formatDayTimeLocal(shop.nextEventAt),
                        count: shop.upcomingCount,
                      })}
                </span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => unlink.mutate({ slug, storeId: shop.storeId })}
                disabled={unlink.isPending}
              >
                <Trash2Icon className="size-4" />
                {m.groups_members_remove()}
              </Button>
            </RowListItem>
          ))}
        </RowList>
      ) : (
        <Empty>
          <EmptyDescription>{m.groups_shops_none_linked()}</EmptyDescription>
        </Empty>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <AddShopPicker slug={slug} disabled={atLimit} />
        <span className="text-muted-foreground text-xs">
          {m.groups_shops_linked_count({ count: data.items.length, limit: data.limit })}
        </span>
      </div>
    </SettingsSection>
  );
}

function AddShopPicker({ slug, disabled }: { slug: string; disabled: boolean }) {
  const [term, setTerm] = useState("");
  const link = useLinkFriendGroupShop();
  const search = useFriendGroupShopSearch(slug, term);
  const results = search.data?.items ?? [];
  const byId = new Map(results.map((shop) => [shop.storeId, shop]));
  const tooShort = term.trim().length < SHOP_SEARCH_MIN_LENGTH;

  return (
    <ComboboxPicker
      size="sm"
      className="w-auto"
      triggerRender={<Button variant="outline" size="sm" />}
      triggerIcon={<PlusIcon className="size-4" />}
      triggerLabel={m.groups_shops_add()}
      contentClassName="w-96 max-w-[90vw]"
      aria-label={m.groups_shops_add()}
      searchPlaceholder={m.groups_shops_search_placeholder()}
      disabled={disabled || link.isPending}
      options={results.map((shop) => ({
        value: shop.storeId,
        label: shop.name,
        disabled: shop.linked,
      }))}
      renderOption={(option) => {
        const shop = byId.get(option.value);
        return shop ? <ShopOption shop={shop} /> : option.label;
      }}
      filter="none"
      query={term}
      onQueryChange={setTerm}
      hint={tooShort ? m.groups_shops_search_prompt() : undefined}
      loading={!tooShort && search.isPending}
      loadingText={m.groups_shops_searching()}
      emptyText={m.groups_shops_search_empty()}
      value={null}
      onChange={(storeId) => {
        const shop = storeId === null ? undefined : byId.get(storeId);
        if (shop && !shop.linked) {
          link.mutate({ slug, storeId: shop.storeId });
        }
      }}
      clearOnSelect
    />
  );
}

function ShopOption({ shop }: { shop: FriendGroupShopSearchResult }) {
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate font-medium">{shop.name}</span>
        <span className="text-muted-foreground truncate text-xs">
          {[shop.location, m.groups_shops_upcoming_count({ count: shop.upcomingCount })]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      {shop.linked ? (
        <span className="text-muted-foreground text-xs">{m.groups_shops_linked()}</span>
      ) : null}
    </>
  );
}
