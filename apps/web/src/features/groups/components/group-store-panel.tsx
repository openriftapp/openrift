import type { FriendGroupDetailResponse } from "@openrift/shared/types/api/friend-group";
import { StoreIcon } from "lucide-react";
import { useState } from "react";

import { ConfirmActionButton } from "@/components/confirm-action-dialog";
import { SettingsSection } from "@/components/layout/settings-section";
import { Button } from "@/components/ui/button";
import { SimpleSelect } from "@/components/ui/simple-select";
import { GroupJoiningField } from "@/features/groups/components/group-joining-field";
import {
  useOfferGroupToStore,
  useUpdateFriendGroup,
  useWithdrawStoreOffer,
} from "@/features/groups/hooks/use-friend-group-mutations";
import { useFriendGroupShops } from "@/features/groups/hooks/use-friend-group-shops";
import { m } from "@/paraglide/messages.js";

/** For the group's owner: who may join a store's group, or handing a player's group to a store. */
export function GroupStorePanel({ slug, data }: { slug: string; data: FriendGroupDetailResponse }) {
  return data.store === null ? (
    <HandOver slug={slug} offeredTo={data.storeOffer?.storeName ?? null} />
  ) : (
    <Joining slug={slug} isOpen={data.group.isOpen} storeName={data.store.name} />
  );
}

function Joining({
  slug,
  isOpen,
  storeName,
}: {
  slug: string;
  isOpen: boolean;
  storeName: string;
}) {
  const update = useUpdateFriendGroup();
  return (
    <SettingsSection
      id="store"
      className="scroll-mt-28"
      title={m.groups_run_by({ store: storeName })}
    >
      <GroupJoiningField
        isOpen={isOpen}
        disabled={update.isPending}
        onChange={(next) => update.mutate({ slug, isOpen: next })}
      />
    </SettingsSection>
  );
}

function HandOver({ slug, offeredTo }: { slug: string; offeredTo: string | null }) {
  const { data: shops } = useFriendGroupShops(slug);
  const offer = useOfferGroupToStore();
  const withdraw = useWithdrawStoreOffer();
  const [storeId, setStoreId] = useState<string | null>(null);
  const stores = shops.items.filter((shop) => shop.isManaged);
  const target = stores.find((store) => store.storeId === storeId);

  async function handleOffer() {
    if (target) {
      await offer.mutateAsync({ slug, storeId: target.storeId });
    }
  }

  return (
    <SettingsSection
      id="store"
      className="scroll-mt-28"
      title={
        <span className="flex items-center gap-2">
          <StoreIcon className="size-4" />
          {m.groups_handover_title()}
        </span>
      }
      description={m.groups_handover_description()}
    >
      {offeredTo === null ? (
        stores.length === 0 ? (
          <p className="text-muted-foreground">{m.groups_handover_no_store()}</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <SimpleSelect
              items={stores.map((store) => ({ value: store.storeId, label: store.name }))}
              value={storeId}
              onChange={setStoreId}
              label={m.groups_handover_store()}
              placeholder={m.groups_handover_store()}
              className="w-64"
            />
            <ConfirmActionButton
              trigger={<Button variant="outline" />}
              disabled={target === undefined}
              onConfirm={handleOffer}
              title={m.groups_handover_confirm_title({ store: target?.name ?? "" })}
              description={m.groups_handover_confirm_description()}
              confirmLabel={m.groups_handover_offer()}
              destructive={false}
            >
              {m.groups_handover_offer()}
            </ConfirmActionButton>
          </div>
        )
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>{m.groups_handover_waiting({ store: offeredTo })}</p>
          <Button
            variant="outline"
            size="sm"
            pending={withdraw.isPending}
            onClick={() => withdraw.mutate(slug)}
          >
            {m.groups_handover_withdraw()}
          </Button>
        </div>
      )}
    </SettingsSection>
  );
}
